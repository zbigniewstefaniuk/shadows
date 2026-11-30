"""AI depth for the Where Your Heart Is studio (Depth Anything V2 Large, run locally on the GPU).

Single photo (used by the studio server's asset manager):
    D:\\depth-ai\\venv\\Scripts\\python.exe -I tools\\make_depth.py <in.jpg> <out_dir> <id>
  writes <out_dir>\\<id>_depthL.png  16-bit depth packed as R = high byte, G = low byte (what studio3/src/targets/depthLayers.ts loadDepth prefers)
         <out_dir>\\<id>_depth.png   8-bit grey copy (fallback / thumbnail; media.json "depth" points here)
  prints one JSON line: {"ok": true, "depthL": ..., "depth": ..., "w": .., "h": .., "seconds": ..}; exit code 1 + {"ok": false, "error": ...} on failure

Batch (re-doing the library; keeps existing 8-bit maps unless --write8):
    ...python.exe -I tools\\make_depth.py --batch <media_dir> <preview_dir> [--write8] id1 id2 ...

Video (RGB-D for the particle engine):
    ...python.exe -I tools\\make_depth.py --video <in.mp4> <out_dir> <id>
  writes <out_dir>\\<id>_rgbd.mp4   colour on top, AI depth (grey, near = white) underneath: W x 2H, all-intra, same frames and rate
         <out_dir>\\<id>_rgbd.json  {"gain", "fps", "frames", "w", "h", "shots"} (gain = brightness match like the photo subject gain)
  prints one JSON line like the photo mode. Depth per frame at 518 px (flip-averaged), each frame scale/shift-aligned to the previous
  one and lightly smoothed in time (depth models normalise every frame on their own -> flicker); hard cuts are detected, nothing is
  blended across a cut, and depth is normalised per shot.

How the depth is made, per photo:
  * relative inverse depth (near = high) at two input sizes, each averaged with a mirrored pass:
      518 px short side (the model's training size) -> globally consistent shape
      1036 px short side -> sharp silhouettes, hair, fingers, facial relief (falls back to 840 / 518 px if the GPU runs out of memory)
  * fused: the 1036 pass (scale/shift-aligned) + the 518 pass's low-frequency correction, spread edge-aware so no glow crosses silhouettes
  * normalised robustly (0.1 / 99.9 percentiles) to 0..1 at the photo's own size

Environment: the Python env and the model cache live in D:\\depth-ai (venv\\ and hf\\), not in a temp folder.
The first run downloads the model (~1.3 GB) into D:\\depth-ai\\hf; later runs work offline.
"""
import json
import os
import subprocess
import sys
import time

DEPTH_HOME = r"D:\depth-ai"
os.environ.setdefault("HF_HOME", os.path.join(DEPTH_HOME, "hf"))
for _k, _v in (("HF_HUB_DISABLE_SYMLINKS_WARNING", "1"), ("HF_HUB_DISABLE_PROGRESS_BARS", "1"), ("TRANSFORMERS_VERBOSITY", "error")):
    os.environ.setdefault(_k, _v)
MODEL = "depth-anything/Depth-Anything-V2-Large-hf"
if os.path.isdir(os.path.join(os.environ["HF_HOME"], "hub", "models--" + MODEL.replace("/", "--"))):
    os.environ.setdefault("HF_HUB_OFFLINE", "1")   # cached: never touch the network

import numpy as np  # noqa: E402
import torch  # noqa: E402
import torch.nn.functional as F  # noqa: E402
from PIL import Image  # noqa: E402
from transformers import AutoImageProcessor, AutoModelForDepthEstimation  # noqa: E402

HI_SIZES = (1036, 840, 518)   # multiples of 14


class Depth:
    def __init__(self):
        self.dev = "cuda" if torch.cuda.is_available() else "cpu"
        self.dtype = torch.float16 if self.dev == "cuda" else torch.float32
        self.proc = AutoImageProcessor.from_pretrained(MODEL)
        self.model = AutoModelForDepthEstimation.from_pretrained(MODEL, dtype=self.dtype).to(self.dev).eval()

    def _predict(self, img, short, out_hw=None):
        W, H = img.size
        H, W = out_hw or (H, W)
        x = self.proc(images=img, return_tensors="pt", size={"height": short, "width": short}, keep_aspect_ratio=True,
                      ensure_multiple_of=14, do_resize=True)["pixel_values"].to(self.dev, self.dtype)
        with torch.no_grad():
            a = self.model(pixel_values=x).predicted_depth
            b = self.model(pixel_values=torch.flip(x, dims=[3])).predicted_depth
            d = (a + torch.flip(b, dims=[2])) * 0.5
            d = F.interpolate(d[:, None].float(), size=(H, W), mode="bicubic", align_corners=False)[0, 0]
        return d.cpu().numpy().astype(np.float64)

    def __call__(self, img):
        """Fused, normalised inverse depth 0..1 (near = 1) at the image's own size."""
        lo = self._predict(img, 518)
        hi = None
        for s in HI_SIZES:
            try:
                hi = self._predict(img, s)
                self.hi_used = s
                break
            except torch.cuda.OutOfMemoryError:
                torch.cuda.empty_cache()
        A = np.stack([hi.ravel(), np.ones(hi.size)], 1)
        sc, sh = np.linalg.lstsq(A, lo.ravel(), rcond=None)[0]
        hi = hi * sc + sh
        # edge-aware fusion: keep the sharp pass and add the 518 pass's low-frequency correction by normalised convolution
        # with depth edges weighted out, so the correction never smears across a silhouette (a plain frequency split left a
        # ~30 px glow behind heads where the 518 pass is soft)
        sigma = max(img.size) / 160.0
        gy, gx = np.gradient(_blur(hi, 1.0))
        g = np.hypot(gx, gy)
        w = 1.0 / (1.0 + (g / (4.0 * np.median(g) + 1e-12)) ** 2)
        fused = hi + _blur((lo - hi) * w, 2 * sigma) / (_blur(w, 2 * sigma) + 1e-6)
        a, b = np.percentile(fused, [0.1, 99.9])
        if self.dev == "cuda":
            torch.cuda.empty_cache()
        return np.clip((fused - a) / max(b - a, 1e-9), 0, 1)


class SmallDepth:
    """Depth Anything V2 Small (Apache-2.0): one pass at the model's 518 px size - the look the studio's photos were tuned on.
    The user compared it with the Large model's sharper maps and preferred this: sharper depth means harder steps (arm in front of
    the body, hair against a wall), which open more gaps on orbits; the softer Small depth bends instead of tearing."""
    M = "depth-anything/Depth-Anything-V2-Small-hf"

    def __init__(self):
        self.dev = "cuda" if torch.cuda.is_available() else "cpu"
        self.proc = AutoImageProcessor.from_pretrained(self.M)
        self.model = AutoModelForDepthEstimation.from_pretrained(self.M).to(self.dev).eval()

    def __call__(self, img):
        W, H = img.size
        x = self.proc(images=img, return_tensors="pt")["pixel_values"].to(self.dev)
        with torch.no_grad():
            d = self.model(pixel_values=x).predicted_depth
            d = F.interpolate(d[:, None].float(), size=(H, W), mode="bicubic", align_corners=False)[0, 0].cpu().numpy().astype(np.float64)
        return np.clip((d - d.min()) / max(d.max() - d.min(), 1e-9), 0, 1)


def write_small(d, out_dir, pid):
    p = os.path.join(out_dir, pid + "_depth.png")
    Image.fromarray(np.round(d * 255).astype(np.uint8), "L").save(p, optimize=True)
    return p


def _blur(x, sigma):
    r = int(3 * sigma + 0.5)
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    k /= k.sum()
    p = np.pad(x, r, mode="reflect")
    y = np.apply_along_axis(lambda v: np.convolve(v, k, mode="valid"), 1, p)
    return np.apply_along_axis(lambda v: np.convolve(v, k, mode="valid"), 0, y)


def write(d, out_dir, pid, write8=True, preview_dir=None):
    H, W = d.shape
    v = np.round(d * 65535).astype(np.uint32)
    rgb = np.zeros((H, W, 3), np.uint8)
    rgb[..., 0] = v >> 8
    rgb[..., 1] = v & 255
    pL = os.path.join(out_dir, pid + "_depthL.png")
    Image.fromarray(rgb, "RGB").save(pL, optimize=True)
    g8 = Image.fromarray(np.round(d * 255).astype(np.uint8), "L")
    p8 = os.path.join(out_dir, pid + "_depth.png")
    if write8:
        g8.save(p8, optimize=True)
    if preview_dir:
        g8.save(os.path.join(preview_dir, pid + "_depthL.png"))
    return pL, p8


def _probe(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate", "-of", "json", path],
                       capture_output=True, text=True, check=True)
    s = json.loads(r.stdout)["streams"][0]
    return int(s["width"]), int(s["height"]), s["r_frame_rate"]


def _frames(path, W, H):
    """Every decoded frame as RGB uint8 (variable timing kept as-is: one array per frame in the file)."""
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-i", path, "-map", "0:v:0", "-fps_mode", "passthrough", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                         stdout=subprocess.PIPE)
    n = W * H * 3
    try:
        while True:
            b = p.stdout.read(n)
            if len(b) < n:
                break
            yield np.frombuffer(b, np.uint8).reshape(H, W, 3)
    finally:
        p.stdout.close()
        p.wait()


def video(net, src, out_dir, pid):
    W, H, rate = _probe(src)
    h2, w2 = H // 2, W // 2
    deps, shots, prev = [], [0], None
    # pass 1 - depth per frame (half resolution is plenty: depth is smooth and the GPU upsamples it). Each frame is normalised on
    # its own robust 2/98 percentiles - the same scale every frame, no drift (least-squares alignment to the previous smoothed
    # frame shrank the range a little every frame until the depth went flat) - then lightly smoothed in time, reset at hard cuts.
    for f in _frames(src, W, H):
        d = net._predict(Image.fromarray(f), 518, (h2, w2))
        lo, hi = np.percentile(d[::4, ::4], [2, 98])
        d = (d - lo) / max(hi - lo, 1e-9)
        if prev is not None:
            if np.sqrt(np.mean((d[::4, ::4] - prev[::4, ::4]) ** 2)) > 0.22:   # a hard cut: new shot, nothing blended across it
                shots.append(len(deps))
            else:
                d = 0.7 * d + 0.3 * prev
        prev = d
        deps.append(np.clip(d, 0, 1).astype(np.float32))
    if not deps:
        raise ValueError("no frames decoded from " + src)
    # pass 2 - stack colour over depth and encode all-intra (frame-exact seeking), same frame count and rate
    out = os.path.join(out_dir, pid + "_rgbd.mp4")
    enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "%dx%d" % (W, 2 * H), "-r", rate, "-i", "-",
                            "-c:v", "libx264", "-preset", "slow", "-crf", "14", "-g", "1", "-keyint_min", "1", "-pix_fmt", "yuv420p",
                            "-movflags", "+faststart", out], stdin=subprocess.PIPE)
    lum, n = [], 0
    for i, f in enumerate(_frames(src, W, H)):
        if i >= len(deps):
            break
        g = np.asarray(Image.fromarray(np.round(deps[i] * 255).astype(np.uint8), "L").resize((W, H), Image.BILINEAR))
        enc.stdin.write(np.concatenate([f, np.repeat(g[..., None], 3, 2)], 0).tobytes())
        if i % 4 == 0:
            lum.append((((f[::4, ::4].astype(np.float32) / 255) ** 2.2) @ np.array([0.2126, 0.7152, 0.0722], np.float32)).ravel())
        n += 1
    enc.stdin.close()
    if enc.wait() != 0:
        raise RuntimeError("ffmpeg could not encode " + out)
    L = np.sort(np.concatenate(lum))
    lit = L[int(0.6 * L.size):].mean()   # the lit 40% of the picture stands in for the photo "subject"
    meta = {"gain": round(float(np.clip(0.2 / max(0.02, lit), 0.55, 2.4)), 3), "fps": rate, "frames": n, "w": W, "h": H, "shots": len(shots)}
    with open(os.path.join(out_dir, pid + "_rgbd.json"), "w", encoding="utf-8") as fh:
        json.dump(meta, fh)
    return out, meta


def _layers():
    """The two-layer bake (tools/bake_layers.py: BiRefNet matte + LaMa plate). None if its models / packages are missing."""
    try:
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import bake_layers
        return bake_layers, bake_layers.Layers()
    except Exception as e:  # noqa: BLE001 - layers are optional: depth alone still works
        print(json.dumps({"layers_unavailable": "%s: %s" % (type(e).__name__, e)}), file=sys.stderr)
        return None, None


def _check_dir(out_dir):
    """<film>/checks when writing into <film>/assets/media, else <out_dir>/checks."""
    p = os.path.abspath(out_dir)
    if os.path.basename(p).lower() == "media" and os.path.basename(os.path.dirname(p)).lower() == "assets":
        return os.path.join(os.path.dirname(os.path.dirname(p)), "checks")
    return os.path.join(p, "checks")


def main(argv):
    t0 = time.time()
    if argv and argv[0] == "--video":
        try:
            if len(argv) != 4:
                raise ValueError("usage: make_depth.py --video <in.mp4> <out_dir> <id>")
            src, out_dir, pid = argv[1:]
            if not all(c.isalnum() or c in "_-" for c in pid):
                raise ValueError("id may only contain letters, digits, _ and -")
            os.makedirs(out_dir, exist_ok=True)
            out, meta = video(Depth(), src, out_dir, pid)
            print(json.dumps(dict({"ok": True, "rgbd": out, "seconds": round(time.time() - t0, 1)}, **meta)))
            return 0
        except Exception as e:  # noqa: BLE001
            print(json.dumps({"ok": False, "error": "%s: %s" % (type(e).__name__, e)}))
            return 1
    if argv and argv[0] == "--batch":
        media, preview = argv[1], argv[2]
        rest = argv[3:]
        write8 = "--write8" in rest
        ids = [a for a in rest if not a.startswith("--")]
        os.makedirs(preview, exist_ok=True)
        if "--small" in rest:   # Small-model <id>_depth.png only (the studio's photo depth)
            net = SmallDepth()
            for pid in ids:
                t = time.time()
                write_small(net(Image.open(os.path.join(media, pid + ".jpg")).convert("RGB")), media, pid)
                print(pid, "small", "%.1fs" % (time.time() - t), flush=True)
            return 0
        net = Depth()
        bl, layers = _layers() if "--layers" in rest else (None, None)
        print("model on", net.dev, "| layers", "on" if layers else "off", flush=True)
        for pid in ids:
            t = time.time()
            img = Image.open(os.path.join(media, pid + ".jpg")).convert("RGB")
            d = net(img)
            write(d, media, pid, write8, preview)
            info = bl.bake(img, d, net, media, pid, layers, _check_dir(media)) if layers else {}
            print(pid, "%dx%d" % img.size, "hi=%s" % net.hi_used, info, "%.1fs" % (time.time() - t), flush=True)
        return 0
    # single photo: the Small model's <id>_depth.png (the old relief path). --large also writes the Large model's 16-bit
    # <id>_depthL.png, --geo (implies --large) then its real scale <id>_geo.json (tools/make_geo.py, Depth Pro) - what the
    # studio's real-scale geometry reads; --layers additionally runs the two-layer bake (needs --large; its studio path is off).
    want_geo = "--geo" in argv
    want_large, want_layers = "--large" in argv or want_geo, "--layers" in argv
    argv = [a for a in argv if a not in ("--large", "--layers", "--geo")]
    if len(argv) != 3:
        print(json.dumps({"ok": False, "error": "usage: make_depth.py <in.jpg> <out_dir> <id> [--large] [--geo] [--layers]"}))
        return 1
    src, out_dir, pid = argv
    try:
        if not all(c.isalnum() or c in "_-" for c in pid):
            raise ValueError("id may only contain letters, digits, _ and -")
        os.makedirs(out_dir, exist_ok=True)
        img = Image.open(src).convert("RGB")
        p8 = write_small(SmallDepth()(img), out_dir, pid)
        pL, info, hi = None, None, None
        if want_large:
            _net = Depth()
            d = _net(img)
            pL, _ = write(d, out_dir, pid, write8=False)
            hi = getattr(_net, "hi_used", None)
            bl, layers = _layers() if want_layers else (None, None)
            info = bl.bake(img, d, _net, out_dir, pid, layers, _check_dir(out_dir)) if layers else None
        geo = None
        if want_geo:   # optional: without it the studio uses typical lens / distance values for this photo
            try:
                del _net
                torch.cuda.empty_cache()
                sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
                import make_geo
                geo = make_geo.bake(img, d, make_geo.Metric(), out_dir, pid)
            except Exception as e:  # noqa: BLE001
                geo = {"ok": False, "why": "%s: %s" % (type(e).__name__, e)}
        print(json.dumps({"ok": True, "depth": p8, "depthL": pL, "model": "small" + ("+large" if want_large else ""), "w": img.size[0], "h": img.size[1],
                          "hi": hi, "layers": info, "geo": geo, "seconds": round(time.time() - t0, 1)}))
        return 0
    except Exception as e:  # noqa: BLE001 - report any failure to the server as JSON
        print(json.dumps({"ok": False, "error": "%s: %s" % (type(e).__name__, e)}))
        return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
