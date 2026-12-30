"""Real scale for photo depth (Apple Depth Pro, run locally on the GPU): how far away things really are, and the lens.

    D:\\depth-ai\\venv\\Scripts\\python.exe -I tools\\make_geo.py <film_root> [id ...]     (no ids = every photo in assets/media.json)
  writes assets/media/<id>_geo.json  {"a", "b", "fpx", "fov", "w", "h", "r2", "kept", "zs", "model"}
  prints one JSON line per photo; a photo whose fit fails gets no _geo.json (the studio keeps its old depth path for it).

Why: Depth Anything (the studio's depth) is relative. It says what is in front of what, never how far, so the studio used
to squash every photo into the same thin slab (subject ~0.28 deep, background a flat card ~0.5 behind it). Depth Pro
measures metres and the field of view, but its maps are less dependable (on p6 it put the whole frame at ~1 m), so it is
used only for the SCALE: inverse depth 1/Z (1/m) is fitted as an affine function of the Large model's map,
    1/Z = a * dL + b          dL = <id>_depthL.png (16-bit, near = 1)
robustly (outliers trimmed by 3 MAD, three rounds). The Large map keeps the shape; a, b and the focal length give the
real distances. studio3/src/targets/depth-layers.ts (loadDepth, geoDepth) reads the json and the 16-bit map.
fpx = focal length in source pixels (Depth Pro's horizontal field of view over the photo's width).
A photo without <id>_depthL.png gets one first (make_depth.Depth; its 8-bit <id>_depth.png is left alone).
"""
import json
import os
import sys
import time

DEPTH_HOME = r"D:\depth-ai"
os.environ.setdefault("HF_HOME", os.path.join(DEPTH_HOME, "hf"))
for _k, _v in (("HF_HUB_DISABLE_SYMLINKS_WARNING", "1"), ("HF_HUB_DISABLE_PROGRESS_BARS", "1"), ("TRANSFORMERS_VERBOSITY", "error")):
    os.environ.setdefault(_k, _v)
MODEL = "apple/DepthPro-hf"
if os.path.isdir(os.path.join(os.environ["HF_HOME"], "hub", "models--" + MODEL.replace("/", "--"))):
    os.environ.setdefault("HF_HUB_OFFLINE", "1")   # cached: never touch the network

import numpy as np  # noqa: E402
import torch  # noqa: E402
from PIL import Image  # noqa: E402

R2_MIN, KEPT_MIN = 0.8, 0.6   # a fit below either is not trusted (no _geo.json)


class Metric:
    """Depth Pro: metric depth (m) and the horizontal field of view (deg) at the image's own size."""

    def __init__(self, dtype=torch.float16):
        from transformers import DepthProForDepthEstimation, DepthProImageProcessorFast
        self.dev = "cuda" if torch.cuda.is_available() else "cpu"
        self.dtype = dtype if self.dev == "cuda" else torch.float32
        self.proc = DepthProImageProcessorFast.from_pretrained(MODEL)
        self.model = DepthProForDepthEstimation.from_pretrained(MODEL, dtype=self.dtype).to(self.dev).eval()

    def __call__(self, img):
        W, H = img.size
        with torch.no_grad():
            x = self.proc(images=img, return_tensors="pt").to(self.dev)
            x["pixel_values"] = x["pixel_values"].to(self.dtype)
            r = self.proc.post_process_depth_estimation(self.model(**x), target_sizes=[(H, W)])[0]
        return r["predicted_depth"].float().cpu().numpy(), float(r["field_of_view"])


def load_large(path):
    rgb = np.asarray(Image.open(path).convert("RGB"), np.float64)
    return (rgb[..., 0] * 256 + rgb[..., 1]) / 65535


def fit(dL, Z, step=4):
    """1/Z = a * dL + b, trimmed least squares. Returns (a, b, r2, kept share)."""
    x = dL[::step, ::step].ravel()
    z = Z[::step, ::step].ravel()
    ok = np.isfinite(z) & (z > 0.2) & (z < 300)
    x, y = x[ok], 1.0 / z[ok]
    keep = np.ones(x.size, bool)
    a = b = 0.0
    for _ in range(3):
        A = np.stack([x[keep], np.ones(keep.sum())], 1)
        a, b = np.linalg.lstsq(A, y[keep], rcond=None)[0]
        r = y - (a * x + b)
        mad = np.median(np.abs(r[keep] - np.median(r[keep]))) + 1e-9
        keep = np.abs(r) < 3 * 1.4826 * mad
    yk = y[keep]
    r2 = 1 - np.sum((yk - (a * x[keep] + b)) ** 2) / max(np.sum((yk - yk.mean()) ** 2), 1e-12)
    return float(a), float(b), float(r2), float(keep.mean())


def bake(img, dL, metric, out_dir, pid):
    W, H = img.size
    Z, fov = metric(img)
    a, b, r2, kept = fit(dL, Z)
    fpx = 0.5 * W / np.tan(np.radians(fov) / 2)
    info = {"id": pid, "a": round(a, 6), "b": round(b, 6), "fpx": round(float(fpx), 1), "fov": round(fov, 2), "w": W, "h": H,
            "r2": round(r2, 4), "kept": round(kept, 3), "zMedian": round(float(np.median(Z)), 2), "model": MODEL}
    p = os.path.join(out_dir, pid + "_geo.json")
    if a <= 0 or r2 < R2_MIN or kept < KEPT_MIN:
        info["ok"] = False
        info["why"] = "fit not trusted (a <= 0, r2 < %.2f or kept < %.2f)" % (R2_MIN, KEPT_MIN)
        if os.path.exists(p):
            os.remove(p)   # a stale geo from an earlier bake must not outlive a failed one
        return info
    with open(p, "w", encoding="utf-8") as fh:
        json.dump({k: info[k] for k in ("a", "b", "fpx", "fov", "w", "h", "r2", "kept", "model")}, fh)
    info["ok"] = True
    return info


def main(argv):
    if not argv:
        print(__doc__)
        return 1
    root, ids = argv[0], argv[1:]
    media = json.load(open(os.path.join(root, "assets", "media.json"), encoding="utf-8"))
    photos = [m for m in media if m.get("type") == "photo" and m.get("depth") and (not ids or m["id"] in ids)]
    jobs = []
    for m in photos:
        src = os.path.join(root, m["src"].lstrip("/"))
        pL = os.path.join(root, m["depth"].lstrip("/")).replace("_depth.png", "_depthL.png")
        jobs.append((m["id"], src, pL))
    missing = [j for j in jobs if not os.path.isfile(j[2])]
    if missing:   # the Large model's 16-bit map first (one model on the GPU at a time)
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import make_depth
        net = make_depth.Depth()
        for pid, src, pL in missing:
            make_depth.write(net(Image.open(src).convert("RGB")), os.path.dirname(pL), os.path.basename(pL)[: -len("_depthL.png")], write8=False)
            print(json.dumps({"id": pid, "depthL": "made"}), flush=True)
        del net
        torch.cuda.empty_cache()
    metric = Metric()
    bad = 0
    for pid, src, pL in jobs:
        t = time.time()
        try:
            info = bake(Image.open(src).convert("RGB"), load_large(pL), metric, os.path.dirname(pL), pid)
        except Exception as e:  # noqa: BLE001 - one bad photo must not stop the rest
            info = {"id": pid, "ok": False, "why": "%s: %s" % (type(e).__name__, e)}
        info["s"] = round(time.time() - t, 1)
        bad += not info["ok"]
        print(json.dumps(info), flush=True)
    return 1 if bad == len(jobs) else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
