import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from photo_depth.settings import CUTOUT_CACHE, MODEL_CACHE

os.environ.setdefault("HF_HOME", MODEL_CACHE)
os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
os.environ.setdefault("HF_HUB_DISABLE_PROGRESS_BARS", "1")
os.environ.setdefault("TRANSFORMERS_VERBOSITY", "error")
if os.path.isdir(CUTOUT_CACHE):
    os.environ.setdefault("HF_HUB_OFFLINE", "1")

USAGE = "usage: make_depth.py (<photo> <out_dir> <id>)... | make_depth.py --video <in.mp4> <out_dir> <id>"
NAMES_PER_ORDER = 3


def read_orders(names: list[str]) -> list[tuple[str, str, str]]:
    if not names or len(names) % NAMES_PER_ORDER:
        raise ValueError(USAGE)
    orders = list(zip(*(names[place::NAMES_PER_ORDER] for place in range(NAMES_PER_ORDER)), strict=True))
    for _source, out_dir, media_id in orders:
        if not all(character.isalnum() or character in "_-" for character in media_id):
            raise ValueError("id may only contain letters, digits, _ and -")
        os.makedirs(out_dir, exist_ok=True)
    return orders


def bake_photos(names: list[str]) -> list[dict]:
    from photo_depth import pipeline

    return pipeline.bake_photos([pipeline.PhotoOrder(*order) for order in read_orders(names)])


def bake_video(names: list[str]) -> list[dict]:
    import video_depth

    rgbd, details = video_depth.bake(*read_orders(names)[0])
    return [{"rgbd": rgbd, **details}]


def main(arguments: list[str]) -> int:
    started = time.time()
    is_video = arguments[:1] == ["--video"]
    try:
        baked = bake_video(arguments[1:]) if is_video else bake_photos(arguments)
    except Exception as error:
        print(json.dumps({"ok": False, "error": f"{type(error).__name__}: {error}"}))
        return 1
    for result in baked:
        print(json.dumps({"ok": True, **result, "seconds": round(time.time() - started, 1)}))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
