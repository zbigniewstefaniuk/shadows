import json
import os
import sys
import time

DEPTH_HOME = r"D:\depth-ai"
MODEL_CACHE = os.path.join(DEPTH_HOME, "hf")
CUTOUT_CACHE = os.path.join(MODEL_CACHE, "hub", "models--onnx-community--BiRefNet-ONNX")
os.environ.setdefault("HF_HOME", MODEL_CACHE)
os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
os.environ.setdefault("HF_HUB_DISABLE_PROGRESS_BARS", "1")
os.environ.setdefault("TRANSFORMERS_VERBOSITY", "error")
if os.path.isdir(CUTOUT_CACHE):
    os.environ.setdefault("HF_HUB_OFFLINE", "1")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402

USAGE = "usage: make_depth.py <photo> <out_dir> <id> | make_depth.py --video <in.mp4> <out_dir> <id>"
INVERSE_DEPTH_PERCENTILES = (0.1, 99.9)
PACKED_MAX = 65535


def save_depth(depth: np.ndarray, out_dir: str, photo_id: str) -> None:
    packed = np.round(depth * PACKED_MAX).astype(np.uint16)
    channels = np.stack([packed >> 8, packed & 255, np.zeros_like(packed)], axis=-1).astype(np.uint8)
    Image.fromarray(channels).save(os.path.join(out_dir, photo_id + "_depthL.png"))
    Image.fromarray(np.round(depth * 255).astype(np.uint8)).save(os.path.join(out_dir, photo_id + "_depth.png"))


def bake_geometry(photo: Image.Image, out_dir: str, photo_id: str) -> dict:
    from scene_geometry import GeometryModel

    scene = GeometryModel()(photo)
    inverse = 1 / scene.metres
    farthest, nearest = np.percentile(inverse, INVERSE_DEPTH_PERCENTILES)
    save_depth(np.clip((inverse - farthest) / (nearest - farthest), 0, 1), out_dir, photo_id)
    geometry = {"a": float(nearest - farthest), "b": float(farthest), "fpx": scene.focal_pixels}
    with open(os.path.join(out_dir, photo_id + "_geo.json"), "w", encoding="utf-8") as file:
        json.dump(geometry, file)
    return geometry


def bake_person(photo: Image.Image, out_dir: str, photo_id: str) -> dict:
    try:
        import make_person
        import torch

        torch.cuda.empty_cache()
        return make_person.bake(photo, make_person.Cutout(), out_dir, photo_id)
    except Exception as error:
        return {"ok": False, "why": f"{type(error).__name__}: {error}"}


def bake_photo(source: str, out_dir: str, photo_id: str) -> dict:
    photo = Image.open(source).convert("RGB")
    return {"geo": bake_geometry(photo, out_dir, photo_id), "person": bake_person(photo, out_dir, photo_id)}


def bake_video(source: str, out_dir: str, video_id: str) -> dict:
    import video_depth

    rgbd, details = video_depth.bake(source, out_dir, video_id)
    return {"rgbd": rgbd, **details}


def main(arguments: list[str]) -> int:
    started = time.time()
    is_video = arguments[:1] == ["--video"]
    names = arguments[1:] if is_video else arguments
    try:
        if len(names) != 3:
            raise ValueError(USAGE)
        source, out_dir, media_id = names
        if not all(character.isalnum() or character in "_-" for character in media_id):
            raise ValueError("id may only contain letters, digits, _ and -")
        os.makedirs(out_dir, exist_ok=True)
        baked = (bake_video if is_video else bake_photo)(source, out_dir, media_id)
    except Exception as error:
        print(json.dumps({"ok": False, "error": f"{type(error).__name__}: {error}"}))
        return 1
    print(json.dumps({"ok": True, **baked, "seconds": round(time.time() - started, 1)}))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
