"""Motion push for RGB-D clips: optical flow (RAFT) -> a "push" field the particles ride, packed into the RGB-D clip.

    D:\\depth-ai\\venv\\Scripts\\python.exe -I tools\\make_flow.py <src.mp4> <out_dir> <id> [--stats] [key=value ...]

Reads  <out_dir>\\<id>_rgbd.mp4 + .json (tools/make_depth.py --video) and the source clip <src.mp4> (same frames).
Writes <out_dir>\\<id>_rgbdp.mp4 (the plain _rgbd clip stays as it is), three panels stacked (W x 2.5H, all-intra, same frames):
         colour (H) / AI depth, flow-stabilised (H) / push field (H/2: Dx in the left half, Dy in the right half)
       <out_dir>\\<id>_rgbdp.json: the _rgbd.json fields plus "stack": 2.5 and "push": {...} (written last: the studio only
       trusts a finished clip). studio3/src/targets/video.ts prefers _rgbdp over _rgbd.

The idea (the user's: "like wind, like water - push it gently and it barely moves, push it fast and particles go"):
  * v = the footage's own motion per pixel (RAFT forward + backward; pixels that fail the forward/backward check are
    occluded or unreliable and never push). The camera's global motion (an affine fit) is mostly removed, so a pan or a
    drone move does not blow the whole picture apart - only things moving IN the picture push.
  * a soft knee: below G0 frame-heights/s nothing happens, above G1 the full excess velocity pushes.
  * D (displacement, uv units) is advected with the content and relaxes back with time constant TAU (water drag):
        D_t(x) = D_{t-1}(x + B_t(x)) * exp(-dt / TAU) + K * excess(x) * dt
    so a fast arm throws its particles ahead of it, they drift, and settle back when it stops.
  * depth is stabilised with the same flow (warp the previous stabilised depth, blend where the flow is consistent):
    the per-frame AI depth "breathes"; this removes most of that flicker.
The shader (studio3 engine/glsl.ts unpack) decodes D, adds per-particle variation, swirl and fade.
"""
import json
import math
import os
import subprocess
import sys
import time

import numpy as np
import torch
import torch.nn.functional as F

os.environ.setdefault("TORCH_HOME", r"D:\depth-ai\torch")
from torchvision.models.optical_flow import Raft_Large_Weights, raft_large  # noqa: E402

DMAX = 0.35   # |D| that maps to the panel's full range (uv units); the shader uses the same constant
DEFAULTS = {"g0": 0.35, "g1": 1.1, "tau": 0.45, "k": 0.35, "comp": 1.0, "stab": 0.6, "ts": 0.0}
NOISE_PX = 0.3   # RAFT jitter floor (half-res px/frame): slower than this is never motion
TS_REF, TS_MAX = 0.9, 6.0   # slow-motion estimate: the clip's p99 object speed against a real-time booth clip (v3), at most 6x


def _probe(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate",
                        "-of", "json", path], capture_output=True, text=True, check=True)
    s = json.loads(r.stdout)["streams"][0]
    return int(s["width"]), int(s["height"]), s["r_frame_rate"]


def _frames(path, W, H):
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-i", path, "-map", "0:v:0", "-fps_mode", "passthrough", "-f", "rawvideo",
                          "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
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


def _rate(r):
    a, b = (r.split("/") + ["1"])[:2]
    return float(a) / float(b)


def _grid(h, w, dev):
    ys, xs = torch.meshgrid(torch.arange(h, device=dev, dtype=torch.float32), torch.arange(w, device=dev, dtype=torch.float32), indexing="ij")
    return xs, ys


def _warp(img, flow, xs, ys):
    """img (C,h,w) sampled at x + flow(x) (flow (2,h,w) in pixels), border-clamped bilinear"""
    h, w = img.shape[-2:]
    gx = (xs + flow[0]) / max(w - 1, 1) * 2 - 1
    gy = (ys + flow[1]) / max(h - 1, 1) * 2 - 1
    g = torch.stack([gx, gy], -1)[None]
    return F.grid_sample(img[None], g, mode="bilinear", padding_mode="border", align_corners=True)[0]


class Flow:
    def __init__(self, dev):
        self.dev = dev
        self.w = Raft_Large_Weights.C_T_SKHT_V2
        self.net = raft_large(weights=self.w, progress=False).to(dev).eval()
        self.tf = self.w.transforms()

    @torch.no_grad()
    def __call__(self, a, b):
        """a, b: (3,h,w) uint8 tensors -> flow a->b (2,h,w) pixels"""
        x, y = self.tf(a[None], b[None])
        return self.net(x.to(self.dev), y.to(self.dev), num_flow_updates=12)[-1][0]


def _affine(v, ok, xs, ys):
    """least-squares affine motion field fitted to v (2,h,w) on reliable pixels (two passes, rejecting outliers)"""
    h, w = xs.shape
    sel = ok[::4, ::4].reshape(-1)
    X = torch.stack([xs[::4, ::4].reshape(-1) / w, ys[::4, ::4].reshape(-1) / h, torch.ones_like(sel, dtype=torch.float32)], 1)
    Y = v[:, ::4, ::4].reshape(2, -1).T
    m = sel.clone()
    A = torch.zeros(3, 2, device=v.device)
    for _ in range(2):
        if m.sum() < 30:
            return torch.zeros_like(v)
        A = torch.linalg.lstsq(X[m], Y[m]).solution
        r = (X @ A - Y).norm(dim=1)
        m = sel & (r < 2.5 * r[m].median() + 0.25)
    Xf = torch.stack([xs / w, ys / h, torch.ones_like(xs)], 0).reshape(3, -1).T
    return (Xf @ A).T.reshape(2, h, w)


def _slowmo(src, W, H, fw, fh, flow, xs, ys, fps, P):
    """slow-motion factor of a clip: how much faster than its footage the event really was. Estimated from the p99 object speed
    on every 3rd frame pair (camera motion removed), against a real-time reference; 1 = real time, at most TS_MAX."""
    prev, sp = None, []
    for i, f in enumerate(_frames(src, W, H)):
        if i % 3 > 1:
            continue
        cur = torch.from_numpy(np.ascontiguousarray(f)).permute(2, 0, 1).to(xs.device)
        cur = F.interpolate(cur[None].float(), size=(fh, fw), mode="area")[0].round().clamp(0, 255).to(torch.uint8)
        if i % 3 == 1 and prev is not None:
            v = -flow(cur, prev)
            v = v - P["comp"] * _affine(v, torch.ones(fh, fw, dtype=torch.bool, device=v.device), xs, ys)
            v = v * (v.norm(dim=0) > NOISE_PX)
            sp.append((v.norm(dim=0) * fps / fh)[::2, ::2].flatten().cpu())
        prev = cur
    if not sp:
        return 1.0
    S = torch.cat(sp)
    p99 = float(torch.quantile(S[:: max(1, S.numel() // 2_000_000)], 0.99))
    return float(min(TS_MAX, max(1.0, TS_REF / max(p99, 1e-3))))


def run(src, out_dir, pid, P, stats_only=False):
    rgbd = os.path.join(out_dir, pid + "_rgbd.mp4")
    meta_p = os.path.join(out_dir, pid + "_rgbd.json")
    meta = json.load(open(meta_p, encoding="utf-8"))
    W, H, rate = _probe(src)
    W2, H2, _ = _probe(rgbd)
    if (W2, H2) != (W, 2 * H):
        raise ValueError("%s is %dx%d, expected %dx%d (colour over depth of %s)" % (rgbd, W2, H2, W, 2 * H, src))
    fps, dt = _rate(rate), 1 / _rate(rate)
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    flow = Flow(dev)
    # flow and push field at half resolution, rounded to RAFT's multiple of 8
    fw, fh = max(8, (W // 2) // 8 * 8), max(8, (H // 2) // 8 * 8)
    xs, ys = _grid(fh, fw, dev)
    ts = P["ts"] if P["ts"] > 0 else _slowmo(src, W, H, fw, fh, flow, xs, ys, fps, P)
    # slow-motion footage: the physics runs on the event's real speed (x ts) and its real time (drift lasts ts x longer on screen)
    decay = math.exp(-dt / (P["tau"] * ts))
    pw, ph = W // 2, H // 2   # push panel: Dx | Dy, each pw x ph

    enc = None
    out = os.path.join(out_dir, pid + "_rgbdp.mp4")
    out_tmp = out + ".tmp.mp4"
    if not stats_only:
        enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "%dx%d" % (W, H * 5 // 2), "-r", rate,
                                "-i", "-", "-c:v", "libx264", "-preset", "slow", "-crf", "14", "-g", "1", "-keyint_min", "1",
                                "-pix_fmt", "yuv420p", "-movflags", "+faststart", out_tmp], stdin=subprocess.PIPE)
    prev = None
    D = torch.zeros(2, fh, fw, device=dev)
    ds_prev = None
    speeds, dmag, pushed, cuts, n = [], [], [], 0, 0
    flick_raw, flick_stab = [], []
    d_raw_prev = None
    t0 = time.time()
    for f, rd in zip(_frames(src, W, H), _frames(rgbd, W, 2 * H)):
        dep = torch.from_numpy(rd[H:, :, 0].astype(np.float32) / 255).to(dev)   # the depth panel (grey)
        small = torch.from_numpy(np.ascontiguousarray(f)).permute(2, 0, 1).to(dev)
        small = F.interpolate(small[None].float(), size=(fh, fw), mode="area")[0].round().clamp(0, 255).to(torch.uint8)
        dep_s = F.interpolate(dep[None, None], size=(fh, fw), mode="area")[0, 0]
        cut = False
        if prev is not None:
            fwd, bwd = flow(prev, small), flow(small, prev)   # prev->cur at prev's grid, cur->prev at cur's grid
            back = _warp(fwd, bwd, xs, ys)                      # fwd sampled where each current pixel came from
            err = (bwd + back).norm(dim=0)
            ok = err < 0.6 + 0.06 * (bwd.norm(dim=0) + back.norm(dim=0))
            if ok.float().mean() < 0.25:
                cut = True
        if prev is None or cut:
            D.zero_()
            ds = dep_s.clone()
            cuts += int(cut)
        else:
            v = -bwd                                            # content motion at the current pixel, px/frame (half res)
            v = v - P["comp"] * _affine(v, ok, xs, ys)          # take out most of the camera's own motion
            v = v * ok * (v.norm(dim=0) > NOISE_PX)
            sp = v.norm(dim=0) * fps / fh * ts                  # frame heights per second, real time
            e = ((sp - P["g0"]) / max(P["g1"] - P["g0"], 1e-6)).clamp(0, 1)
            e = e * e * (3 - 2 * e)                             # soft knee
            u = torch.stack([v[0] * fps / fw, v[1] * fps / fh]) * e   # excess velocity, uv per second
            D = _warp(D, bwd, xs, ys) * decay * torch.where(ok, 1.0, 0.6) + P["k"] * u * dt
            m = D.norm(dim=0, keepdim=True)
            D = D * torch.clamp(DMAX / m.clamp_min(1e-6), max=1.0)
            ds = torch.where(ok, P["stab"] * _warp(ds_prev[None], bwd, xs, ys)[0] + (1 - P["stab"]) * dep_s, dep_s)
            speeds.append(sp[::2, ::2].flatten().cpu())
            if n % 3 == 0:
                still = (sp < 0.05) & ok
                if d_raw_prev is not None and still.sum() > 100:
                    flick_raw.append(float((dep_s - d_raw_prev)[still].abs().mean()))
                    flick_stab.append(float((ds - ds_prev)[still].abs().mean()))
        dmag.append(float(D.norm(dim=0).max()))
        pushed.append(float((D.norm(dim=0) > 0.01).float().mean()))
        d_raw_prev, ds_prev, prev = dep_s, ds, small
        if enc is not None:
            dfull = F.interpolate(ds[None, None], size=(H, W), mode="bilinear", align_corners=False)[0, 0]
            g = (dfull.clamp(0, 1) * 255).round().to(torch.uint8).cpu().numpy()
            Dp = F.interpolate(D[None], size=(ph, pw), mode="bilinear", align_corners=False)[0]
            q = 0.5 + 0.5 * torch.sign(Dp) * torch.sqrt((Dp.abs() / DMAX).clamp(0, 1))   # sqrt: fine steps for small pushes
            q = (q * 255).round().clamp(0, 255).to(torch.uint8).cpu().numpy()
            panel = np.full((H // 2, W), 128, np.uint8)
            panel[:ph, :pw] = q[0]
            panel[:ph, pw:2 * pw] = q[1]
            frame = np.concatenate([f, np.repeat(g[..., None], 3, 2), np.repeat(panel[..., None], 3, 2)], 0)
            enc.stdin.write(frame.tobytes())
        n += 1
    if enc is not None:
        enc.stdin.close()
        if enc.wait() != 0:
            raise RuntimeError("ffmpeg could not encode " + out_tmp)
    S = torch.cat(speeds) if speeds else torch.zeros(1)
    q = lambda p: round(float(torch.quantile(S[:: max(1, S.numel() // 2_000_000)], p)), 3)
    st = {"ts": round(ts, 2), "frames": n, "cuts": cuts, "speed_p50": q(.5), "speed_p90": q(.9), "speed_p99": q(.99), "dmax_peak": round(max(dmag), 3),
          "pushed_mean": round(float(np.mean(pushed)), 4), "pushed_peak": round(max(pushed), 4),
          "depth_flicker_raw": round(float(np.mean(flick_raw)), 5) if flick_raw else None,
          "depth_flicker_stab": round(float(np.mean(flick_stab)), 5) if flick_stab else None, "seconds": round(time.time() - t0, 1)}
    if stats_only:
        return st
    if n != meta.get("frames", n):
        os.remove(out_tmp)
        raise ValueError("frame count mismatch: %d decoded, %s in the json" % (n, meta.get("frames")))
    os.replace(out_tmp, out)
    meta.update({"stack": 2.5, "push": dict(P, ts=round(ts, 2), dmax=DMAX, layout="colour/depth/push(Dx|Dy)"), "stab": P["stab"]})
    with open(os.path.join(out_dir, pid + "_rgbdp.json"), "w", encoding="utf-8") as fh_:
        json.dump(meta, fh_)
    return st


def main(argv):
    stats = "--stats" in argv
    argv = [a for a in argv if a != "--stats"]
    kv = dict(a.split("=", 1) for a in argv if "=" in a)
    pos = [a for a in argv if "=" not in a]
    if len(pos) != 3:
        print(json.dumps({"ok": False, "error": "usage: make_flow.py <src.mp4> <out_dir> <id> [--stats] [g0= g1= tau= k= comp= stab=]"}))
        return 2
    P = dict(DEFAULTS, **{k: float(v) for k, v in kv.items() if k in DEFAULTS})
    try:
        st = run(*pos, P, stats_only=stats)
        print(json.dumps(dict({"ok": True}, **st)))
        return 0
    except Exception as e:  # noqa: BLE001 - one JSON line for the server, whatever failed
        print(json.dumps({"ok": False, "error": "%s: %s" % (type(e).__name__, e)}))
        return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
