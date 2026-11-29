"""Two-layer bake for a photo (used by make_depth.py): artist + background, ready for the particle engine.

  <id>_fg.jpg     artist colour, decontaminated at the matte edge (background tint removed using the inpainted plate)
  <id>_fgL.png    R,G = artist depth (16-bit, near = high, same scale as <id>_depthL.png), B = artist matte (alpha)
                  - inside the matte the AI depth; near and outside its edge the interior depth extended outwards, so no
                    background depth bleeds into hair / outline
  <id>_plate.jpg  background with the artist removed and the hole filled by LaMa
  <id>_bgL.png    R,G = background depth (16-bit): the AI depth of the filled plate, aligned to the original depth, used only
                  inside the hole; elsewhere the original depth

  check sheet (checks/<id>_check.jpg): photo | matte | artist | plate | artist depth | background depth | orbit -20 / +20 deg
  (the orbit previews are a z-buffered splat of both layers; magenta = nothing covers that pixel)

Models (ONNX, run by ONNX Runtime - no downloaded Python code):
  matte    onnx-community/BiRefNet-ONNX  onnx/model_fp16.onnx   (BiRefNet, MIT)
  inpaint  Carve/LaMa-ONNX               lama_fp32.onnx         (LaMa, Apache-2.0)
"""
import os

import numpy as np
import torch  # noqa: F401 - must be imported before onnxruntime so ORT uses torch's CUDA 12 / cuDNN 9 DLLs
import onnxruntime as ort
from huggingface_hub import hf_hub_download
from PIL import Image, ImageFilter

PROVIDERS = ["CUDAExecutionProvider", "CPUExecutionProvider"]
ort.set_default_logger_severity(3)   # errors only (graph-optimiser notices are noise)


def _session(repo, f):
    so = ort.SessionOptions()
    so.log_severity_level = 3
    return ort.InferenceSession(hf_hub_download(repo, f), sess_options=so, providers=PROVIDERS)


class Layers:
    def __init__(self):
        self.matte_net = _session("onnx-community/BiRefNet-ONNX", "onnx/model_fp16.onnx")
        self.lama = _session("Carve/LaMa-ONNX", "lama_fp32.onnx")

    def matte(self, img):
        """Artist alpha 0..1 at the image's size (BiRefNet at 1024 x 1024)."""
        W, H = img.size
        x = np.asarray(img.resize((1024, 1024), Image.BICUBIC), np.float32) / 255.0
        x = ((x - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]).astype(np.float32).transpose(2, 0, 1)[None]
        y = self.matte_net.run(None, {self.matte_net.get_inputs()[0].name: x})[0][0, 0].astype(np.float32)
        if y.min() < 0 or y.max() > 1:   # logits -> probability
            y = 1 / (1 + np.exp(-y))
        return np.asarray(Image.fromarray(y).resize((W, H), Image.BILINEAR), np.float32).clip(0, 1)

    def inpaint(self, img, hole):
        """LaMa fill of hole (bool HxW) at 512 x 512, upscaled and pasted into the hole with a soft edge."""
        W, H = img.size
        x = np.asarray(img.resize((512, 512), Image.BICUBIC), np.float32).transpose(2, 0, 1)[None] / 255.0
        m = (np.asarray(Image.fromarray(hole.astype(np.uint8) * 255).resize((512, 512), Image.BILINEAR)) > 0).astype(np.float32)[None, None]
        y = self.lama.run(None, {"image": x, "mask": m})[0][0].transpose(1, 2, 0)
        if y.max() > 2:
            y = y / 255.0
        fill = np.asarray(Image.fromarray((y.clip(0, 1) * 255).round().astype(np.uint8)).resize((W, H), Image.BICUBIC), np.float32) / 255.0
        soft = np.asarray(Image.fromarray(hole.astype(np.uint8) * 255).filter(ImageFilter.GaussianBlur(3)), np.float32)[..., None] / 255.0
        return np.asarray(img, np.float32) / 255.0 * (1 - soft) + fill * soft


def push_pull(val, wt):
    """Fill pixels with weight 0 from the valid ones around them (pyramid), smooth and seam-free."""
    levels = [(val.astype(np.float64), wt.astype(np.float64))]
    while min(levels[-1][0].shape[:2]) > 1:
        v, w = levels[-1]
        h2, w2 = (v.shape[0] + 1) // 2, (v.shape[1] + 1) // 2
        pv = np.zeros((h2 * 2, w2 * 2) + v.shape[2:]); pw = np.zeros((h2 * 2, w2 * 2))
        pv[:v.shape[0], :v.shape[1]] = v * (w[..., None] if v.ndim == 3 else w); pw[:w.shape[0], :w.shape[1]] = w
        sw = pw.reshape(h2, 2, w2, 2).sum((1, 3))
        sv = pv.reshape(h2, 2, w2, 2, *v.shape[2:]).sum((1, 3))
        nv = sv / np.maximum(sw, 1e-9)[(...,) + (None,) * (v.ndim - 2)]
        levels.append((nv, np.minimum(1.0, sw)))
    for i in range(len(levels) - 2, -1, -1):
        v, w = levels[i]
        up = _box3(np.asarray(levels[i + 1][0]).repeat(2, 0).repeat(2, 1))[:v.shape[0], :v.shape[1]]   # smoothed, no 2^k blocks
        ww = w[..., None] if v.ndim == 3 else w
        levels[i] = (v * ww + up * (1 - ww), np.ones_like(w))
    return levels[0][0]


def _box3(x):
    p = np.pad(x, ((1, 1), (1, 1)) + ((0, 0),) * (x.ndim - 2), mode="edge")
    return sum(p[i:i + x.shape[0], j:j + x.shape[1]] for i in range(3) for j in range(3)) / 9.0


def _dilate(mask, r):
    return np.asarray(Image.fromarray(mask.astype(np.uint8) * 255).filter(ImageFilter.MaxFilter(2 * r + 1))) > 0


def _erode(mask, r):
    return np.asarray(Image.fromarray(mask.astype(np.uint8) * 255).filter(ImageFilter.MinFilter(2 * r + 1))) > 0


def _save16(path, d, b=None):
    v = np.round(np.clip(d, 0, 1) * 65535).astype(np.uint32)
    rgb = np.zeros(d.shape + (3,), np.uint8)
    rgb[..., 0] = v >> 8
    rgb[..., 1] = v & 255
    if b is not None:
        rgb[..., 2] = np.round(np.clip(b, 0, 1) * 255).astype(np.uint8)
    Image.fromarray(rgb, "RGB").save(path, optimize=True)


def _orbit(fg, a, dfg, plate, dbg, ang, out_w=300):
    """Tiny z-buffered splat of both layers seen from an orbit of `ang` radians (magenta = uncovered)."""
    H, W = a.shape
    s = 3
    ys, xs = np.mgrid[0:H:s, 0:W:s]
    u, v = (xs + .5) / W, (ys + .5) / H
    th = np.percentile(dfg[a > .5], 10) if (a > .5).any() else .5

    def pts(d, front):
        z = (d[ys, xs] - th) * (.6 if front else .5) - (0 if front else .3)
        return (u * 2 - 1) * .75 * (3.2 - z) / 3.2, (1 - 2 * v) * (3.2 - z) / 3.2, z

    out_h = int(out_w * 4 / 3)
    img = np.zeros((out_h, out_w, 3)); img[:] = (1, 0, 1)
    c, sn = np.cos(ang), np.sin(ang)
    P = []
    for front, col, d, keep in ((False, plate, dbg, np.ones_like(a, bool)), (True, fg, dfg, a > .5)):
        X, Y, Z = pts(d, front)
        k = keep[ys, xs]
        P.append((X[k], Y[k], Z[k], col[ys, xs][k]))
    X, Y, Z, C = (np.concatenate([p[i] for p in P]) for i in range(4))
    Xr, Zr = c * X + sn * Z, -sn * X + c * Z
    dist = 3.2 - Zr
    px = ((Xr / dist) / (.75 / 3.2) * .5 + .5) * out_w
    py = ((-Y / dist) / (1.0 / 3.2) * .5 + .5) * out_h
    o = np.argsort(Zr)   # painter's order over both layers: far first, nearer overwrite
    for dx in (0, 1):
        for dy in (0, 1):
            ix, iy = (px[o] + dx).astype(int), (py[o] + dy).astype(int)
            ok = (ix >= 0) & (ix < out_w) & (iy >= 0) & (iy < out_h)
            img[iy[ok], ix[ok]] = C[o][ok]
    return img


def bake(img, depth, net, out_dir, pid, layers, check_dir=None):
    """img: PIL RGB, depth: HxW 0..1 (near = 1) from make_depth.Depth, net: that Depth instance (for the plate's depth)."""
    W, H = img.size
    I = np.asarray(img, np.float32) / 255.0
    a = layers.matte(img)
    a[a < .02] = 0
    hole = _dilate(a > .02, max(6, W // 120))
    plate = layers.inpaint(img, hole)
    # foreground colour decontamination: I = a*F + (1-a)*B  ->  F = (I - (1-a)*B) / a
    F = np.where(a[..., None] > .98, I, np.clip((I - (1 - a[..., None]) * plate) / np.maximum(a[..., None], .05), 0, 1))
    F = np.where(a[..., None] > .02, F, I)
    # artist depth: the interior (matte eroded) extended out over the soft edge and beyond, so hair / outline keep the artist's depth
    core = _erode(a > .5, max(2, W // 300))
    dfg = push_pull(depth, core.astype(np.float64)) if core.any() else depth.copy()
    dfg = np.where(core, depth, dfg)
    # background depth: the plate's own AI depth, aligned to the original depth on clean background, used inside the hole
    dp = net(Image.fromarray((plate * 255).round().astype(np.uint8)))
    clean = ~_dilate(hole, max(4, W // 200))
    if clean.sum() > 1000:
        A = np.stack([dp[clean][::7], np.ones(clean[clean].size)[::7]], 1)
        sc, sh = np.linalg.lstsq(A, depth[clean][::7], rcond=None)[0]
        dp = dp * sc + sh
    soft = np.asarray(Image.fromarray(hole.astype(np.uint8) * 255).filter(ImageFilter.GaussianBlur(4)), np.float32) / 255.0
    dbg = np.clip(depth * (1 - soft) + dp * soft, 0, 1)

    Image.fromarray((F * 255).round().astype(np.uint8)).save(os.path.join(out_dir, pid + "_fg.jpg"), quality=93)
    Image.fromarray((plate * 255).round().astype(np.uint8)).save(os.path.join(out_dir, pid + "_plate.jpg"), quality=92)
    _save16(os.path.join(out_dir, pid + "_fgL.png"), dfg, a)
    _save16(os.path.join(out_dir, pid + "_bgL.png"), dbg)
    info = {"matte": round(float(a.mean()), 3), "hole": round(float(hole.mean()), 3)}
    if check_dir:
        os.makedirs(check_dir, exist_ok=True)
        tw = 300
        th_ = int(tw * H / W)
        tile = lambda arr: np.asarray(Image.fromarray((np.clip(arr, 0, 1) * 255).round().astype(np.uint8)).resize((tw, th_), Image.BILINEAR))
        grey = lambda d: np.repeat(d[..., None], 3, 2)
        over = I * (.35 + .65 * a[..., None]) + (1 - a[..., None]) * np.array([0, 0, .25])
        fgv = F * a[..., None] + (1 - a[..., None]) * .5
        o1 = _orbit(F, a, dfg, plate, dbg, -.35, tw)
        o2 = _orbit(F, a, dfg, plate, dbg, .35, tw)
        row = [tile(I), tile(over), tile(fgv), tile(plate), tile(grey(dfg * (a > .02) + .15 * (a <= .02))), tile(grey(dbg)),
               np.asarray(Image.fromarray((o1 * 255).astype(np.uint8)).resize((tw, th_))), np.asarray(Image.fromarray((o2 * 255).astype(np.uint8)).resize((tw, th_)))]
        Image.fromarray(np.concatenate(row, 1)).save(os.path.join(check_dir, pid + "_check.jpg"), quality=88)
    return info
