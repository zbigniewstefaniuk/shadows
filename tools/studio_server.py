import contextlib
import http.server
import itertools
import json
import math
import os
import queue
import re
import secrets
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
import threading
import time
import traceback
import typing
import urllib.parse
import zlib
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass

APP_NAME = "Particle Studio"
ROOT = FRAMES = APP_DIR = ""
MEDIA_JSON = MEDIA_DIR = SONGS_DIR = PROJECTS_DIR = IMPORTS_JSON = RENDERS = ""
DEPTH_HOME = os.environ.get("DEPTH_HOME", r"D:\depth-ai")
VENV_PYTHON = ("Scripts", "python.exe") if os.name == "nt" else ("bin", "python")
DEPTH_PY = os.environ.get("WYHI_DEPTH_PY", os.path.join(DEPTH_HOME, "venv", *VENV_PYTHON))
DEPTH_TOOL = ANALYSE_PY = ""

LOCK = threading.Lock()
JOBS: dict[str, str] = {}
DEPTH_BATCH_MAX = 8
IMG_EXT = {".jpg", ".jpeg", ".png", ".webp"}
VID_EXT = {".mp4", ".mov", ".m4v", ".webm"}
PICKUP_BAR = -1
AUDIO_EXT = {".wav", ".mp3", ".m4a", ".aac", ".flac", ".aif", ".aiff", ".ogg", ".opus"}
KINDS = {"intro", "section", "build", "gap", "drop", "breakdown", "outro"}
LIBRARY_ID = re.compile(r"^[a-z0-9][a-z0-9_\-]{0,40}$")
DEFAULT_BEATS_PER_BAR = 4
MAX_BEATS_PER_BAR = 12
RENDER_FOLDER = "movie-"
STILL_ENDING = "_still.jpg"
STILL_URL = re.compile(r"/assets/media/([A-Za-z0-9_\-]+)" + re.escape(STILL_ENDING) + "$")
STILL_SIZE = 640
STILL_FRAMES_COMPARED = 100
STILL_TIMEOUT_S = 30
LOOK_CELLS = 16
LOOK_ALIKE = 5
LOOK_SAME_LENGTH_S = 0.5
LOOK_SAME_SHAPE = 0.03
LOOK_VIDEO_AT = (0.2, 0.5, 0.8)
LOOK_WORKERS = 2
LOOK_TIMEOUT_S = 30
FRAME_WHITE = 235
FRAME_WHITE_SHARE = 0.97
FRAME_ENDS_SHARE = 0.5
FRAME_SOFT_PX = 3
FRAME_MAX_PART = 3
WHITE_PIXELS = bytes(level >= FRAME_WHITE for level in range(256))
CROPPED_ENDING = "_cropped.jpg"
FINE_AS_IT_IS = re.compile(r"^(name|frame|twin:[A-Za-z0-9_\-]+)$")
RENDER_IDLE_S = 600
MAX_FRAME_BYTES = 30_000_000
CHUNK = 1 << 20
OPEN_RANGE_BYTES = 1 << 20
MAX_JSON = 4 << 20
SLUG_LENGTH = 32
PROJECT_VERSION = 3
VERSION_GAP_S = 600
ANY_REVISION = "*"
LOCAL_HOSTS = {"127.0.0.1", "localhost", "::1"}
PUBLIC_DIRS = {"assets", "frames", "renders"}
BUILT_DIR = "app"
OLD_APP_URL = "/studio3/"
USAGE = "usage: python -I studio_server.py <film_dir> <frames_dir> <port>"


class HttpError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status


def configure(argv: list[str]) -> int:
    global ROOT, FRAMES, APP_DIR, MEDIA_JSON, MEDIA_DIR, SONGS_DIR, PROJECTS_DIR, IMPORTS_JSON, RENDERS
    global DEPTH_TOOL, ANALYSE_PY
    if len(argv) != 4:
        sys.exit(USAGE)
    ROOT, FRAMES = os.path.abspath(argv[1]), os.path.abspath(argv[2])
    APP_DIR = os.path.join(ROOT, "studio3", "dist")
    MEDIA_JSON = os.path.join(ROOT, "assets", "media.json")
    MEDIA_DIR = os.path.join(ROOT, "assets", "media")
    SONGS_DIR = os.path.join(ROOT, "assets", "songs")
    PROJECTS_DIR = os.path.join(ROOT, "assets", "projects")
    IMPORTS_JSON = os.path.join(PROJECTS_DIR, "_imports.json")
    RENDERS = os.path.join(ROOT, "renders")
    DEPTH_TOOL = os.path.join(ROOT, "tools", "make_depth.py")
    ANALYSE_PY = os.path.join(ROOT, "tools", "song_analyse.py")
    for d in (FRAMES, RENDERS, MEDIA_DIR):
        os.makedirs(d, exist_ok=True)
    if not os.path.isfile(MEDIA_JSON):
        write_media([])
    return int(argv[3])


def safe_name(s: object, default: str) -> str:
    return re.sub(r'[<>:"/\\|?*\x00-\x1f]', "", str(s or ""))[:80].strip(" .") or default


def free_name(folder: str, name: str, endings: tuple[str, ...]) -> str:
    names = itertools.chain([name], (f"{name} ({number})" for number in itertools.count(2)))
    return next(n for n in names if not any(os.path.exists(os.path.join(folder, n + e)) for e in endings))


def move_to_trash(path: str, trash: str) -> None:
    os.makedirs(trash, exist_ok=True)
    name, ending = os.path.splitext(os.path.basename(path))
    shutil.move(path, os.path.join(trash, free_name(trash, name, (ending,)) + ending))


def slug(text: object, default: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", str(text).lower()).strip("-") or default
    if len(base) > SLUG_LENGTH:
        base = base[:SLUG_LENGTH].rsplit("-", 1)[0] or base[:SLUG_LENGTH]
    return base


def write_json_atomic(path: str, obj: object) -> None:
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(obj, fh, indent=1)
    os.replace(tmp, path)


def remove_quietly(path: str) -> None:
    with contextlib.suppress(OSError):
        os.remove(path)


def run(cmd: list[str], timeout: float | None = None) -> subprocess.CompletedProcess:
    return subprocess.run(
        cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout, check=False
    )


def ffmpeg(*args: str) -> list[str]:
    return ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *args]


def read_media() -> list[dict]:
    with open(MEDIA_JSON, encoding="utf-8") as fh:
        return json.load(fh)


def write_media(media: list[dict]) -> None:
    write_json_atomic(MEDIA_JSON, media)


def find_media(media: list[dict], mid: object) -> dict:
    e = next((x for x in media if x.get("id") == mid), None)
    if not e:
        raise HttpError(404, "no such media")
    return e


def flat_depth_png(path: str, v: int = 128) -> None:
    w = h = 4
    raw = b"".join(b"\x00" + bytes([v]) * w for _ in range(h))

    def chunk(t: bytes, d: bytes) -> bytes:
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)

    with open(path, "wb") as fh:
        fh.write(
            b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 0, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw))
            + chunk(b"IEND", b"")
        )


MADE_FROM = (
    r"(_depth\.png|_depthL\.png|_geo\.json|_person\.png|_labels\.png|_rgbd\.mp4|_rgbd\.json|_rgbdp\.mp4|_rgbdp\.json"
    r"|_fgL\.png|_bgL\.png|_fg\.jpg|_plate\.jpg|_still\.jpg|_cropped\.jpg|\.[A-Za-z0-9]+)$"
)


def trash_files(mid: str) -> None:
    trash = os.path.join(MEDIA_DIR, "_removed")
    made_from = re.compile(re.escape(mid) + MADE_FROM)
    for f in os.listdir(MEDIA_DIR):
        if made_from.match(f):
            move_to_trash(os.path.join(MEDIA_DIR, f), trash)


def rgbd_base(e: dict) -> str:
    return os.path.splitext(os.path.join(ROOT, e["src"]))[0]


def public(media: list[dict]) -> list[dict]:
    return [dict(e, rgbd=os.path.isfile(rgbd_base(e) + "_rgbd.json")) if e.get("type") == "video" else e for e in media]


def make_still(mid: str) -> None:
    with LOCK:
        e = next((x for x in read_media() if x.get("id") == mid), None)
    if not e:
        return
    source = os.path.join(ROOT, e["src"])
    still = os.path.join(MEDIA_DIR, mid + STILL_ENDING)
    part = f"{still}.{secrets.token_hex(4)}.part"
    best_frame = f"thumbnail=n={STILL_FRAMES_COMPARED}," if e["type"] == "video" else ""
    shape = f"scale={STILL_SIZE}:{STILL_SIZE}:force_original_aspect_ratio=decrease:force_divisible_by=2"
    try:
        run(
            ffmpeg("-i", source, "-vf", best_frame + shape, "-frames:v", "1", "-q:v", "4", "-f", "mjpeg", part),
            STILL_TIMEOUT_S,
        )
        if os.path.getsize(part) > 0:
            os.replace(part, still)
    except (OSError, subprocess.TimeoutExpired) as problem:
        print("no still for", mid, problem, flush=True)
    finally:
        remove_quietly(part)


class Gray(typing.NamedTuple):
    width: int
    height: int
    pixels: bytes


class Crop(typing.NamedTuple):
    x: int
    y: int
    width: int
    height: int


@dataclass(frozen=True)
class Look:
    width: int
    height: int
    size: int
    inside: Crop
    framed: bool
    picture: bytes


LOOKS: dict[tuple[str, int, int], Look | None] = {}


def gray_picture(path: str, at: float) -> Gray | None:
    seek = ["-ss", f"{at:.2f}"] if at else []
    one_picture = ["-frames:v", "1", "-pix_fmt", "gray", "-c:v", "pgm", "-f", "image2pipe", "-"]
    shown = subprocess.run(
        ffmpeg(*seek, "-i", path, *one_picture), capture_output=True, timeout=LOOK_TIMEOUT_S, check=False
    ).stdout
    if not shown:
        return None
    _format, size, _brightest, pixels = shown.split(b"\n", 3)
    width, height = map(int, size.split())
    return Gray(width, height, pixels)


def white_edge(white_share: typing.Callable[[int], float], length: int) -> int:
    edge = next((n for n in range(length // FRAME_MAX_PART) if white_share(n) < FRAME_WHITE_SHARE), 0)
    ends_sharply = edge > 0 and white_share(edge + FRAME_SOFT_PX) < FRAME_ENDS_SHARE
    return edge + FRAME_SOFT_PX if ends_sharply else 0


def inside_of_frame(gray: Gray) -> Crop:
    width, height, pixels = gray
    white = pixels.translate(WHITE_PIXELS)

    def row(y: int) -> float:
        return white.count(1, y * width, (y + 1) * width) / width

    top, bottom = white_edge(row, height), white_edge(lambda n: row(height - 1 - n), height)
    middle = white[top * width : (height - bottom) * width]

    def column(x: int) -> float:
        return middle[x::width].count(1) / (height - top - bottom)

    left, right = white_edge(column, width), white_edge(lambda n: column(width - 1 - n), width)
    has_frame = (top and bottom) or (left and right)
    return Crop(left, top, width - left - right, height - top - bottom) if has_frame else Crop(0, 0, width, height)


def shrunk(gray: Gray, inside: Crop) -> bytes:
    columns = [inside.x + inside.width * n // LOOK_CELLS for n in range(LOOK_CELLS + 1)]
    rows = [inside.y + inside.height * n // LOOK_CELLS for n in range(LOOK_CELLS + 1)]
    return bytes(
        sum(sum(gray.pixels[y * gray.width + left : y * gray.width + right]) for y in range(top, bottom))
        // max(1, (right - left) * (bottom - top))
        for top, bottom in itertools.pairwise(rows)
        for left, right in itertools.pairwise(columns)
    )


def look_at(path: str, e: dict) -> Look | None:
    is_video = e["type"] == "video"
    moments = [float(e.get("duration") or 0) * part for part in LOOK_VIDEO_AT] if is_video else [0.0]
    shots = [shot for at in moments if (shot := gray_picture(path, at))]
    if not shots:
        return None
    first = shots[0]
    whole = Crop(0, 0, first.width, first.height)
    inside = whole if is_video else inside_of_frame(first)
    picture = b"".join(shrunk(shot, inside) for shot in shots)
    return Look(first.width, first.height, os.path.getsize(path), inside, inside != whole, picture)


def look_of(e: dict) -> Look | None:
    path = os.path.join(ROOT, e["src"])
    if not os.path.isfile(path):
        return None
    file = os.stat(path)
    key = (path, file.st_size, file.st_mtime_ns)
    if key not in LOOKS:
        LOOKS[key] = look_at(path, e)
    return LOOKS[key]


def show_the_same(a: dict, look_a: Look, b: dict, look_b: Look) -> bool:
    if a["type"] != b["type"] or len(look_a.picture) != len(look_b.picture):
        return False
    if f"twin:{a['id']}" in b.get("fine", []) or f"twin:{b['id']}" in a.get("fine", []):
        return False
    if abs(a.get("duration", 0) - b.get("duration", 0)) > LOOK_SAME_LENGTH_S:
        return False
    shape_a, shape_b = (look.inside.width / look.inside.height for look in (look_a, look_b))
    if abs(shape_a / shape_b - 1) > LOOK_SAME_SHAPE:
        return False
    difference = sum(abs(x - y) for x, y in zip(look_a.picture, look_b.picture, strict=True))
    return difference <= LOOK_ALIKE * len(look_a.picture)


def find_faults(media: list[dict]) -> list[dict]:
    with ThreadPoolExecutor(LOOK_WORKERS) as workers:
        looks = list(zip(media, workers.map(look_of, media), strict=True))
    faults = [{"kind": "unreadable", "id": e["id"]} for e, look in looks if not look]
    readable = [(e, look) for e, look in looks if look]
    best_first = sorted(
        readable,
        key=lambda seen: ("figure" in seen[0], not seen[1].framed, seen[1].width * seen[1].height, seen[1].size),
        reverse=True,
    )

    def facts(e: dict, look: Look) -> dict:
        return {"id": e["id"], "width": look.width, "height": look.height, "bytes": look.size, "framed": look.framed}

    kept: list[tuple[dict, Look]] = []
    for e, look in best_first:
        twin = next((other for other in kept if show_the_same(*other, e, look)), None)
        if twin:
            faults.append({"kind": "twin", "drop": facts(e, look), "keep": facts(*twin)})
            continue
        kept.append((e, look))
        if look.framed and "frame" not in e.get("fine", []):
            faults.append({"kind": "frame", "id": e["id"]})
    return faults


def probe_duration(path: str) -> float:
    try:
        r = run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", path], 30)
        return round(float(r.stdout.strip()), 3)
    except (OSError, ValueError, subprocess.TimeoutExpired):
        return 8.0


@dataclass
class DepthJob:
    media_id: str
    source: str
    out_dir: str
    file_id: str
    video: bool
    timeout: float


DEPTH_Q: "queue.Queue[DepthJob]" = queue.Queue()


def make_depth(jobs: list[DepthJob]) -> None:
    if not (os.path.isfile(DEPTH_PY) and os.path.isfile(DEPTH_TOOL)):
        raise RuntimeError("depth tool not installed")
    files = [name for job in jobs for name in (job.source, job.out_dir, job.file_id)]
    r = subprocess.run(
        [DEPTH_PY, "-I", DEPTH_TOOL, *(["--video"] if jobs[0].video else []), *files],
        cwd=ROOT,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=sum(job.timeout for job in jobs),
        check=False,
    )
    line = (r.stdout.strip().splitlines() or ["{}"])[-1]
    try:
        res = json.loads(line)
    except ValueError:
        res = {}
    if r.returncode != 0 or not res.get("ok"):
        raise RuntimeError(res.get("error") or r.stderr[-300:] or f"exit code {r.returncode}")


def run_depth_jobs(jobs: list[DepthJob]) -> None:
    ids = [job.media_id for job in jobs]
    JOBS.update(dict.fromkeys(ids, "running"))
    try:
        make_depth(jobs)
        JOBS.update(dict.fromkeys(ids, "ready"))
    except Exception as e:
        print("depth job failed", *ids, e, flush=True)
        if len(jobs) > 1:
            for job in jobs:
                run_depth_jobs([job])
            return
        JOBS[ids[0]] = "error"
    with LOCK:
        listed = {x.get("id") for x in read_media()}
        for mid in ids:
            if mid not in listed:
                trash_files(mid)
                JOBS.pop(mid, None)


def next_depth_jobs() -> list[DepthJob]:
    jobs = [DEPTH_Q.get()]
    while len(jobs) < DEPTH_BATCH_MAX and not jobs[0].video and DEPTH_Q.queue and not DEPTH_Q.queue[0].video:
        jobs.append(DEPTH_Q.get())
    return jobs


def depth_worker() -> None:
    while True:
        try:
            run_depth_jobs(next_depth_jobs())
        except Exception:
            traceback.print_exc()


def queue_depth(e: dict) -> None:
    mid, src = e["id"], os.path.join(ROOT, e["src"])
    video = e.get("type") == "video"
    if video:
        base = rgbd_base(e)
        out_dir, pid = os.path.dirname(base), os.path.basename(base)
        timeout = max(600, int(120 + 30 * float(e.get("duration") or 8)))
    else:
        out_dir, pid, timeout = MEDIA_DIR, mid, 1200
    JOBS[mid] = "queued"
    DEPTH_Q.put(DepthJob(mid, src, out_dir, pid, video, timeout))


def song_audio(sid: object) -> str:
    if sid and LIBRARY_ID.match(str(sid)):
        p = os.path.join(SONGS_DIR, str(sid), "track.wav")
        if os.path.isfile(p):
            return p
    raise HttpError(404, "this song has no audio to render with")


def read_song(sid: str) -> dict:
    with open(os.path.join(SONGS_DIR, sid, "song.json"), encoding="utf-8") as fh:
        m = json.load(fh)
    m["id"] = sid
    m["audio"] = f"/assets/songs/{sid}/track.m4a"
    m.setdefault("beatsPerBar", DEFAULT_BEATS_PER_BAR)
    if not m.get("bpm") or not m.get("sections"):
        raise ValueError(f"{sid}/song.json has no tempo or no sections")
    return m


def list_songs() -> list[dict]:
    out = []
    if os.path.isdir(SONGS_DIR):
        for sid in sorted(os.listdir(SONGS_DIR)):
            if LIBRARY_ID.match(sid) and os.path.isfile(os.path.join(SONGS_DIR, sid, "song.json")):
                try:
                    out.append(read_song(sid))
                except (OSError, ValueError):
                    pass
    return sorted(out, key=lambda m: str(m.get("name", "")).lower())


def write_song(sid: str, m: dict) -> None:
    fields = ("version", "name", "duration", "bpm", "beatsPerBar", "t0", "sections", "confidence", "source")
    keep = {k: m[k] for k in fields if k in m}
    write_json_atomic(os.path.join(SONGS_DIR, sid, "song.json"), keep)


def project_path(pid: str) -> str:
    return os.path.join(PROJECTS_DIR, pid + ".json")


def removed_project_path(pid: str) -> str:
    return os.path.join(PROJECTS_DIR, "_removed", pid + ".json")


def versions_dir(pid: str) -> str:
    return os.path.join(PROJECTS_DIR, "_versions", pid)


def version_path(pid: str, vid: str) -> str:
    return os.path.join(versions_dir(pid), vid + ".json")


def read_json_file(path: str, missing: str) -> dict:
    try:
        with open(path, encoding="utf-8") as fh:
            return json.load(fh)
    except FileNotFoundError:
        raise HttpError(404, missing) from None


def read_project(pid: str) -> dict:
    return read_json_file(project_path(pid), "no such project")


def revision_of(pid: str) -> str:
    return f'"{os.stat(project_path(pid)).st_mtime_ns}"'


def version_ids(pid: str) -> list[str]:
    try:
        names = [os.path.splitext(file) for file in os.listdir(versions_dir(pid))]
    except FileNotFoundError:
        return []
    return sorted((vid for vid, ext in names if ext == ".json" and vid.isdecimal()), key=int, reverse=True)


def version_due(pid: str) -> bool:
    kept = version_ids(pid)
    return not kept or time.time() - os.path.getmtime(version_path(pid, kept[0])) >= VERSION_GAP_S


def keep_version(pid: str, label: str) -> None:
    path = version_path(pid, str(os.stat(project_path(pid)).st_mtime_ns // 1_000_000))
    if os.path.isfile(path) and not label:
        return
    os.makedirs(versions_dir(pid), exist_ok=True)
    write_json_atomic(path, {"label": label, "project": read_project(pid)})


def list_versions(pid: str) -> dict:
    versions = []
    for vid in version_ids(pid):
        try:
            kept = read_json_file(version_path(pid, vid), "no such version")
            versions.append(
                {
                    "id": vid,
                    "saved": int(vid) / 1000,
                    "label": str(kept["label"]),
                    "clips": len(kept["project"]["clips"]),
                }
            )
        except (OSError, ValueError, HttpError, KeyError, TypeError):
            continue
    return {"versions": versions}


def read_imports() -> dict[str, str]:
    try:
        with open(IMPORTS_JSON, encoding="utf-8") as fh:
            imports = json.load(fh)
    except (OSError, ValueError):
        return {}
    return imports if isinstance(imports, dict) else {}


def project_metas(folder: str) -> list[dict]:
    metas = []
    for file in os.listdir(folder) if os.path.isdir(folder) else []:
        pid, ext = os.path.splitext(file)
        if ext != ".json" or not LIBRARY_ID.match(pid):
            continue
        path = os.path.join(folder, file)
        try:
            meta = read_json_file(path, "no such project").get("meta")
        except (OSError, ValueError, HttpError, AttributeError):
            continue
        if isinstance(meta, dict):
            metas.append({**meta, "id": pid, "saved": os.path.getmtime(path)})
    return sorted(metas, key=lambda m: str(m.get("name", "")).lower())


def list_projects() -> dict:
    return {
        "projects": project_metas(PROJECTS_DIR),
        "removed": project_metas(os.path.join(PROJECTS_DIR, "_removed")),
        "imported": sorted(read_imports()),
    }


def clean_project(body: object, pid: str) -> dict:
    if not (
        isinstance(body, dict)
        and body.get("version") == PROJECT_VERSION
        and isinstance(body.get("meta"), dict)
        and isinstance(body.get("clips"), list)
        and body["clips"]
    ):
        raise HttpError(400, "not a studio project")
    body["meta"]["id"] = pid
    return body


def new_project_id(name: object) -> str:
    base = slug(name, "project")
    pid, k = base, 2
    while os.path.exists(project_path(pid)) or os.path.exists(removed_project_path(pid)):
        pid, k = f"{base}-{k}", k + 1
    return pid


def create_project(body: object, sources: list[str]) -> str:
    project = clean_project(body, "")
    imports = read_imports()
    if any(s in imports for s in sources):
        raise HttpError(409, "this save is already a project")
    os.makedirs(PROJECTS_DIR, exist_ok=True)
    pid = new_project_id(project["meta"].get("name"))
    project["meta"]["id"] = pid
    write_json_atomic(project_path(pid), project)
    if sources:
        write_json_atomic(IMPORTS_JSON, {**imports, **{s: pid for s in sources}})
    return pid


def clean_song_patch(body: dict, current: dict) -> dict:

    def bad(msg: str) -> HttpError:
        return HttpError(400, msg)

    m = dict(current)
    try:
        if "name" in body:
            name = str(body["name"]).strip()[:80]
            if name:
                m["name"] = name
        if "bpm" in body:
            bpm = float(body["bpm"])
            if not 60 <= bpm <= 220:
                raise bad("tempo must be 60-220 BPM")
            m["bpm"] = round(bpm, 3)
        if "beatsPerBar" in body:
            beats = int(body["beatsPerBar"])
            if not 1 <= beats <= MAX_BEATS_PER_BAR:
                raise bad(f"a bar must have 1-{MAX_BEATS_PER_BAR} beats")
            m["beatsPerBar"] = beats
        if "t0" in body:
            t0 = float(body["t0"])
            if not 0 <= t0 < 30:
                raise bad("the first downbeat must be within the first 30 s")
            m["t0"] = round(t0, 4)
        if "sections" in body:
            secs = []
            for s in body["sections"]:
                kind = str(s.get("kind", "section"))
                if kind not in KINDS:
                    raise bad(f"unknown section kind: {kind}")
                bar = float(s["bar"])
                if not (math.isfinite(bar) and bar >= PICKUP_BAR):
                    raise bad(f"a section's bar must be {PICKUP_BAR} or more")
                secs.append({"bar": bar, "label": str(s.get("label", "")).strip()[:40] or kind.title(), "kind": kind})
            if not secs:
                raise bad("a song needs at least one section")
            m["sections"] = sorted(secs, key=lambda s: s["bar"])
    except (ValueError, TypeError, KeyError, AttributeError) as e:
        raise bad(f"bad song correction: {e}") from e
    return m


def analyse_song(sid: str, name: str) -> dict:
    folder = os.path.join(SONGS_DIR, sid)
    out = os.path.join(folder, "song.detected.json")
    r = run([sys.executable, "-I", ANALYSE_PY, os.path.join(folder, "track.wav"), out, "--name", name], 300)
    if r.returncode != 0:
        print("song analysis failed", sid, r.stderr or r.stdout, flush=True)
        reason = r.stderr.strip().rsplit("error: ", 1)[-1][-200:]
        raise HttpError(400, f"the studio could not find this song's tempo: {reason}")
    with open(out, encoding="utf-8") as fh:
        m = json.load(fh)
    with LOCK:
        if os.path.isfile(os.path.join(folder, "song.json")):
            old = read_song(sid)
            if old.get("source"):
                m["source"] = old["source"]
        write_song(sid, m)
        return read_song(sid)


TAG709 = "setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv"
TO709 = "scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int," + TAG709


def fade_args(body: dict, t0: float) -> list[str]:
    f = body.get("fade")
    if not (isinstance(f, (list, tuple)) and len(f) == 2):
        return []
    try:
        start, length = float(f[0]), float(f[1])
    except (TypeError, ValueError):
        return []
    if not (length > 0 and math.isfinite(start) and math.isfinite(length)):
        return []
    s = start - t0
    return ["-af", f"volume='if(lt(t,{s:.4f}),1,max(0,1-(t-{s:.4f})/{length:.4f}))':eval=frame"]


def render_range(body: dict) -> tuple[float, float, int]:
    try:
        t0, t1, fps = float(body["t0"]), float(body["t1"]), int(body["fps"])
    except (KeyError, TypeError, ValueError) as e:
        raise HttpError(400, f"a render needs numbers t0, t1 and fps ({e})") from e
    if not (math.isfinite(t0) and math.isfinite(t1) and 0 <= t0 < t1 and 1 <= fps <= 240):
        raise HttpError(400, "a render needs 0 <= t0 < t1 and 1 <= fps <= 240")
    return t0, t1, fps


class Render:
    def __init__(self, body: dict):
        self.t0, self.t1, self.fps = render_range(body)
        self.audio = song_audio(body.get("song"))
        self.fade = fade_args(body, self.t0)
        self.name = safe_name(body.get("name"), "render")
        self.id = secrets.token_hex(8)
        self.folder = os.path.join(FRAMES, RENDER_FOLDER + self.id)
        self.lock = threading.Lock()
        self.used = time.monotonic()
        os.makedirs(self.folder)

    def file(self, name: str) -> str:
        return os.path.join(self.folder, name)

    def sound(self) -> list[str]:
        cut = ["-ss", f"{self.t0:.3f}", "-t", f"{self.t1 - self.t0:.3f}"]
        return [*cut, "-i", self.audio, "-map", "0:v", "-map", "1:a"]

    def publish(self, *endings: str) -> list[str]:
        with LOCK:
            name = free_name(RENDERS, self.name, endings)
            finished = [os.path.join(RENDERS, name + ending) for ending in endings]
            for ending, path in zip(endings, finished, strict=True):
                shutil.move(self.file("movie" + ending), path)
        return finished

    def receive(self, h: "Handler", number: int) -> None:
        raise NotImplementedError

    def finish(self) -> dict:
        raise NotImplementedError

    def close(self) -> None:
        shutil.rmtree(self.folder, ignore_errors=True)


class StreamRender(Render):
    def encode(self, *args: str) -> None:
        self.log = tempfile.TemporaryFile()
        self.proc = subprocess.Popen(
            ffmpeg(*args),
            stdin=subprocess.PIPE,
            stdout=subprocess.DEVNULL,
            stderr=self.log,
        )
        self.pipe = typing.cast(typing.IO[bytes], self.proc.stdin)

    def problem(self) -> str:
        self.log.seek(0)
        return self.log.read().decode(errors="replace")[-800:] or "ffmpeg stopped"

    def end_encoding(self) -> None:
        with contextlib.suppress(OSError):
            self.pipe.close()
        if self.proc.wait() != 0:
            raise RuntimeError(self.problem())

    def close(self) -> None:
        if self.proc.poll() is None:
            with contextlib.suppress(OSError):
                self.pipe.close()
            self.proc.kill()
            self.proc.wait()
        self.log.close()
        super().close()


class MovieRender(StreamRender):
    def __init__(self, body: dict):
        super().__init__(body)
        self.encoded = 0
        self.early: dict[int, bytes] = {}
        self.encode(
            "-f",
            "image2pipe",
            "-c:v",
            "mjpeg",
            "-framerate",
            str(self.fps),
            "-i",
            "-",
            *self.sound(),
            "-vf",
            TO709,
            "-c:v",
            "libx264",
            "-preset",
            "medium",
            "-crf",
            "16",
            "-pix_fmt",
            "yuv420p",
            *self.fade,
            "-c:a",
            "aac",
            "-b:a",
            "256k",
            "-shortest",
            "-movflags",
            "+faststart",
            self.file("movie.mp4"),
        )

    def receive(self, h: "Handler", number: int) -> None:
        n = h.length()
        if not 0 < n <= MAX_FRAME_BYTES:
            raise HttpError(400, "bad frame")
        frame = h.rfile.read(n)
        if len(frame) != n:
            raise HttpError(400, "the upload was cut short")
        if number >= self.encoded:
            self.early[number] = frame
        while self.encoded in self.early:
            try:
                self.pipe.write(self.early.pop(self.encoded))
            except OSError as e:
                raise HttpError(500, self.problem()) from e
            self.encoded += 1

    def finish(self) -> dict:
        if self.early:
            raise HttpError(409, f"frame {self.encoded} is missing")
        self.end_encoding()
        return {"path": self.publish(".mp4")[0]}


class MasterRender(StreamRender):
    def __init__(self, body: dict):
        super().__init__(body)
        try:
            self.start(body)
        except BaseException:
            Render.close(self)
            raise

    def start(self, body: dict) -> None:
        try:
            w, h = int(body["w"]), int(body["h"])
        except (KeyError, TypeError, ValueError) as e:
            raise HttpError(400, f"a master needs w and h ({e})") from e
        if not (16 <= w <= 8192 and 16 <= h <= 8192 and w % 2 == 0 and h % 2 == 0):
            raise HttpError(400, "w and h must be even and 16-8192")
        total = max(1, round((self.t1 - self.t0) * self.fps))
        need = total * 0.95e6 * (w * h) / (1080 * 1920) + 2e9
        free = shutil.disk_usage(RENDERS).free
        if free < need:
            raise HttpError(
                507, f"not enough disk space: the master needs about {need / 1e9:.1f} GB, {free / 1e9:.1f} GB is free"
            )
        self.frame_bytes = w * h * 6
        self.frames = 0
        self.encode(
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgb48le",
            "-s",
            f"{w}x{h}",
            "-r",
            str(self.fps),
            "-i",
            "-",
            *self.sound(),
            "-vf",
            TO709,
            "-c:v",
            "prores_ks",
            "-profile:v",
            "3",
            "-pix_fmt",
            "yuv422p10le",
            "-vendor",
            "apl0",
            *self.fade,
            "-c:a",
            "pcm_s16le",
            "-shortest",
            self.file("movie.mov"),
        )

    def receive(self, h: "Handler", number: int) -> None:
        n = h.length()
        if n != self.frame_bytes:
            raise HttpError(400, f"a master frame must be {self.frame_bytes} bytes")
        if number != self.frames:
            raise HttpError(409, f"frame {self.frames} is next, not {number}")
        try:
            h.stream_body(self.pipe, n)
        except (OSError, ConnectionError, HttpError) as e:
            reason = self.problem() if self.proc.poll() is not None else str(e)
            self.proc.kill()
            raise HttpError(500, reason) from e
        self.frames += 1

    def finish(self) -> dict:
        self.end_encoding()
        r = run(
            ffmpeg(
                "-i",
                self.file("movie.mov"),
                "-vf",
                "scale=out_color_matrix=bt709:out_range=tv:in_color_matrix=bt709:in_range=tv," + TAG709,
                "-c:v",
                "libx264",
                "-preset",
                "slow",
                "-crf",
                "14",
                "-pix_fmt",
                "yuv420p",
                "-c:a",
                "aac",
                "-b:a",
                "320k",
                "-movflags",
                "+faststart",
                self.file("movie.mp4"),
            )
        )
        if r.returncode != 0:
            return {"path": self.publish(".mov")[0], "delivery_error": r.stderr[-500:] or "ffmpeg failed"}
        master, delivery = self.publish(".mov", ".mp4")
        return {"path": master, "delivery": delivery}


RENDER_KINDS = {"h264": MovieRender, "prores": MasterRender}
OPEN_RENDERS: dict[str, Render] = {}


def open_render(body: dict) -> str:
    kind = RENDER_KINDS.get(body.get("output"))
    if not kind:
        raise HttpError(400, "a render's output is h264 or prores")
    with LOCK:
        idle = [r.id for r in OPEN_RENDERS.values() if time.monotonic() - r.used > RENDER_IDLE_S]
    for rid in idle:
        close_render(rid)
    render = kind(body)
    with LOCK:
        OPEN_RENDERS[render.id] = render
    return render.id


def close_render(rid: str) -> None:
    with LOCK:
        render = OPEN_RENDERS.pop(rid, None)
    if render:
        with render.lock:
            render.close()


@contextlib.contextmanager
def using_render(rid: str):
    with LOCK:
        render = OPEN_RENDERS.get(rid)
    if not render:
        raise HttpError(404, "this render is closed: start it again")
    with render.lock:
        render.used = math.inf
        try:
            yield render
        finally:
            render.used = time.monotonic()


def host_of(value: str) -> str:
    if "://" in value:
        return (urllib.parse.urlsplit(value).hostname or "").lower()
    return (urllib.parse.urlsplit("//" + value).hostname or "").lower()


class Handler(http.server.SimpleHTTPRequestHandler):
    server_version = APP_NAME.replace(" ", "") + "/3"
    _range: tuple[int, int] | None = None
    _cache = "no-store"
    _revision: str | None = None

    def log_message(self, format, *args):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", self._cache)
        self.send_header("Accept-Ranges", "bytes")
        super().end_headers()

    def _json(self, code: int, obj: object) -> None:
        b = json.dumps(obj).encode()
        self._cache = "no-store"
        try:
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(b)))
            if self._revision:
                self.send_header("ETag", self._revision)
            self.end_headers()
            self.wfile.write(b)
        except ConnectionError:
            pass

    def length(self) -> int:
        try:
            n = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            raise HttpError(400, "bad Content-Length") from None
        if n < 0:
            raise HttpError(400, "bad Content-Length")
        return n

    def read_json(self) -> dict:
        n = self.length()
        if n > MAX_JSON:
            raise HttpError(413, "request too large")
        raw = self.rfile.read(n) if n else b""
        if len(raw) != n:
            raise HttpError(400, "the request was cut short")
        try:
            body = json.loads(raw or b"{}")
        except ValueError as e:
            raise HttpError(400, f"bad JSON: {e}") from e
        if not isinstance(body, dict):
            raise HttpError(400, "expected a JSON object")
        return body

    def stream_body(self, out, n: int) -> None:
        buf = bytearray(min(CHUNK, max(n, 1)))
        view = memoryview(buf)
        left = n
        while left > 0:
            got = self.rfile.readinto(view[: min(len(buf), left)])
            if not got:
                raise HttpError(400, "the upload was cut short")
            out.write(view[:got])
            left -= got

    def receive_file(self, path: str, n: int) -> None:
        try:
            with open(path, "wb") as fh:
                self.stream_body(fh, n)
        except BaseException:
            remove_quietly(path)
            raise

    def query(self, key: str, default: str) -> str:
        q = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
        return os.path.basename((q.get(key) or [default])[0])

    def allowed(self) -> bool:
        if host_of(self.headers.get("Host", "")) not in LOCAL_HOSTS:
            return False
        origin = self.headers.get("Origin")
        return self.command in ("GET", "HEAD") or not origin or host_of(origin) in LOCAL_HOSTS

    def dispatch(self) -> None:
        if not self.allowed():
            self.close_connection = True
            return self._json(403, {"error": "the studio server only answers this PC's own pages"})
        path = urllib.parse.urlsplit(self.path).path
        for method, pattern, fn in ROUTES:
            if method == self.command and (m := pattern.match(path)):
                try:
                    code, obj = fn(self, *m.groups())
                except HttpError as e:
                    code, obj = e.status, {"error": str(e)}
                except ConnectionError:
                    return
                except Exception as e:
                    traceback.print_exc()
                    code, obj = 500, {"error": str(e) or type(e).__name__}
                if code >= 400:
                    self.close_connection = True
                return self._json(code, obj)
        if self.command not in ("GET", "HEAD") or path.startswith("/api/"):
            self.close_connection = True
            return self._json(404, {"error": "unknown"})
        if path.startswith(OLD_APP_URL):
            return self.redirect("/")
        return super().do_GET() if self.command == "GET" else super().do_HEAD()

    do_GET = do_HEAD = do_PUT = do_POST = do_PATCH = do_DELETE = dispatch

    def redirect(self, url: str) -> None:
        self.send_response(302)
        self.send_header("Location", url)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def translate_path(self, path):
        found = super().translate_path(path)
        inside = os.path.relpath(found, ROOT)
        folder = inside.split(os.sep)[0]
        if folder in PUBLIC_DIRS:
            return found
        is_page = folder != BUILT_DIR and not os.path.splitext(inside)[1]
        return os.path.join(APP_DIR, "index.html" if is_page or inside == os.curdir else inside)

    def send_head(self):
        self._range = None
        self._cache = "no-store"
        path = self.translate_path(self.path)
        url = urllib.parse.urlsplit(self.path).path
        if (still := STILL_URL.match(url)) and not os.path.isfile(path):
            make_still(still.group(1))
        try:
            f = open(path, "rb")
        except OSError:
            self.send_error(404, "File not found")
            return None
        if url.startswith(f"/{BUILT_DIR}/"):
            self._cache = "public, max-age=31536000, immutable"
        elif not url.startswith(("/frames/", "/renders/")):
            self._cache = "no-cache"
        try:
            st = os.fstat(f.fileno())
            size = st.st_size
            etag = f'"{st.st_mtime_ns:x}-{size:x}"'
            if etag in (t.strip() for t in self.headers.get("If-None-Match", "").split(",")):
                f.close()
                self.send_response(304)
                self.send_header("ETag", etag)
                self.end_headers()
                return None
            rng = self._parse_range(size, etag)
            if rng == "unsatisfiable":
                f.close()
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{size}")
                self.send_header("Content-Length", "0")
                self.end_headers()
                return None
            if rng:
                start, end = rng
                f.seek(start)
                self.send_response(206)
                self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
                self._range = (start, end)
            else:
                self.send_response(200)
            self.send_header("Content-Type", self.guess_type(path))
            self.send_header("Content-Length", str(end - start + 1 if rng else size))
            self.send_header("ETag", etag)
            self.send_header("Last-Modified", self.date_time_string(int(st.st_mtime)))
            self.end_headers()
            return f
        except BaseException:
            f.close()
            raise

    def _parse_range(self, size: int, etag: str):
        rng = self.headers.get("Range")
        if not rng or self.headers.get("If-Range", etag) != etag:
            return None
        m = re.fullmatch(r"\s*bytes=(\d*)-(\d*)\s*", rng)
        if not m or m.group(1) == m.group(2) == "":
            return None
        if m.group(1) == "":
            start, end = max(0, size - int(m.group(2))), size - 1
        else:
            start = int(m.group(1))
            end = min(int(m.group(2)) if m.group(2) else start + OPEN_RANGE_BYTES - 1, size - 1)
        return "unsatisfiable" if start >= size or start > end else (start, end)

    def copyfile(self, source, outputfile):
        left = (self._range[1] - self._range[0] + 1) if self._range else None
        buf = bytearray(CHUNK)
        view = memoryview(buf)
        try:
            while left is None or left > 0:
                got = source.readinto(view if left is None else view[: min(CHUNK, left)])
                if not got:
                    break
                outputfile.write(view[:got])
                if left is not None:
                    left -= got
        except ConnectionError:
            pass


def get_media(h: Handler):
    with LOCK:
        return 200, public(read_media())


def get_media_faults(h: Handler):
    with LOCK:
        media = read_media()
    return 200, find_faults(media)


def get_jobs(h: Handler):
    return 200, dict(JOBS)


def get_songs(h: Handler):
    with LOCK:
        return 200, list_songs()


def put_frame(h: Handler, num: str):
    n = h.length()
    if not 0 < n <= MAX_FRAME_BYTES:
        raise HttpError(400, "bad frame")
    final = os.path.join(FRAMES, num + ".jpg")
    tmp = final + ".part"
    h.receive_file(tmp, n)
    os.replace(tmp, final)
    return 201, {"ok": True}


def post_render(h: Handler):
    return 201, {"id": open_render(h.read_json())}


def put_render_frame(h: Handler, rid: str, number: str):
    with using_render(rid) as render:
        render.receive(h, int(number))
    return 201, {"ok": True}


def post_render_finish(h: Handler, rid: str):
    with using_render(rid) as render:
        movie = render.finish()
    close_render(rid)
    return 200, movie


def delete_render(h: Handler, rid: str):
    close_render(rid)
    return 200, {"ok": True}


def post_media_upload(h: Handler):
    name = h.query("name", "upload")
    stem, ext = os.path.splitext(name)
    ext = ext.lower()
    n = h.length()
    if ext not in IMG_EXT | VID_EXT:
        raise HttpError(400, "only photos (jpg, png, webp) and videos (mp4, mov, webm)")
    if not 0 < n <= 600_000_000:
        raise HttpError(400, "empty or too large")
    base = re.sub(r"[^A-Za-z0-9_\-]", "", stem.replace(" ", "_"))[:20] or "media"
    if base[0].isdigit():
        base = "m" + base
    with LOCK:
        ids = {x.get("id") for x in read_media()}
        files = os.listdir(MEDIA_DIR)
        mid, k = base, 2
        while mid in ids or any(f.startswith((mid + ".", mid + "_")) for f in files):
            mid, k = f"{base}_{k}", k + 1
        dst = os.path.join(MEDIA_DIR, mid + ext)
        with open(dst, "xb"):
            pass
    h.receive_file(dst, n)
    label = re.sub(r"[_\-]+", " ", stem).strip()[:60] or mid
    if ext in IMG_EXT:
        flat_depth_png(os.path.join(MEDIA_DIR, mid + "_depth.png"))
        entry = {
            "id": mid,
            "type": "photo",
            "label": label,
            "src": f"assets/media/{mid}{ext}",
            "depth": f"assets/media/{mid}_depth.png",
            "fx": 0.5,
            "fy": 0.45,
        }
    else:
        entry = {
            "id": mid,
            "type": "video",
            "label": label,
            "src": f"assets/media/{mid}{ext}",
            "duration": probe_duration(dst),
        }
    with LOCK:
        media = read_media()
        media.append(entry)
        write_media(media)
    queue_depth(entry)
    return 201, {"entry": entry, "media": public(media)}


def patch_media(h: Handler, mid: str):
    body = h.read_json()
    with LOCK:
        media = read_media()
        e = find_media(media, mid)
        if isinstance(body.get("label"), str) and body["label"].strip():
            e["label"] = body["label"].strip()[:80]
        for k in ("fx", "fy"):
            v = body.get(k)
            if isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v):
                e[k] = max(0.0, min(1.0, float(v)))
        fine = body.get("fine")
        if isinstance(fine, str) and FINE_AS_IT_IS.match(fine):
            e["fine"] = sorted({*e.get("fine", []), fine})
        write_media(media)
        return 200, {"media": public(media)}


def take_out(media: list[dict], mid: str) -> list[dict]:
    trash_files(mid)
    left = [x for x in media if x.get("id") != mid]
    write_media(left)
    if JOBS.get(mid) in ("ready", "error"):
        JOBS.pop(mid, None)
    return left


def delete_media(h: Handler, mid: str):
    with LOCK:
        media = read_media()
        find_media(media, mid)
        return 200, {"media": public(take_out(media, mid))}


def post_media_merge(h: Handler, mid: str):
    into = h.read_json().get("into")
    if into == mid:
        raise HttpError(400, "a file cannot replace itself")
    with LOCK:
        media = read_media()
        dropped, kept = find_media(media, mid), find_media(media, into)
        kept["replaces"] = [*kept.get("replaces", []), mid, *dropped.get("replaces", [])]
        return 200, {"media": public(take_out(media, mid))}


def post_media_crop(h: Handler, mid: str):
    with LOCK:
        e = find_media(read_media(), mid)
    if JOBS.get(mid) in ("queued", "running"):
        raise HttpError(409, "its AI depth is still being made")
    look = look_of(e)
    if not look or not look.framed:
        raise HttpError(409, "it has no white frame")
    x, y, width, height = look.inside
    cropped = os.path.join(MEDIA_DIR, mid + CROPPED_ENDING)
    part = f"{cropped}.{secrets.token_hex(4)}.part"
    try:
        run(
            ffmpeg(
                "-i",
                os.path.join(ROOT, e["src"]),
                "-vf",
                f"crop={width}:{height}:{x}:{y}",
                "-frames:v",
                "1",
                "-q:v",
                "2",
                "-f",
                "mjpeg",
                part,
            ),
            LOOK_TIMEOUT_S,
        )
        if not os.path.isfile(part) or os.path.getsize(part) == 0:
            raise HttpError(500, "the picture could not be cropped")
        with LOCK:
            media = read_media()
            e = find_media(media, mid)
            trash_files(mid)
            os.replace(part, cropped)
            flat_depth_png(os.path.join(MEDIA_DIR, mid + "_depth.png"))
            e["src"] = f"assets/media/{mid}{CROPPED_ENDING}"
            e["fx"] = max(0.0, min(1.0, (e.get("fx", 0.5) * look.width - x) / width))
            e["fy"] = max(0.0, min(1.0, (e.get("fy", 0.5) * look.height - y) / height))
            write_media(media)
    finally:
        remove_quietly(part)
    queue_depth(e)
    return 200, {"media": public(media)}


def post_media_depth(h: Handler, mid: str):
    with LOCK:
        e = find_media(read_media(), mid)
    if JOBS.get(mid) in ("queued", "running"):
        raise HttpError(409, "already being generated")
    if not os.path.isfile(os.path.join(ROOT, e["src"])):
        raise HttpError(404, "the source file is missing")
    queue_depth(e)
    return 202, {"job": JOBS[mid]}


def post_song_upload(h: Handler):
    name = h.query("name", "song")
    stem, ext = os.path.splitext(name)
    ext = ext.lower()
    n = h.length()
    if ext not in AUDIO_EXT:
        raise HttpError(400, "only audio files (wav, mp3, m4a, flac, aiff, ogg)")
    if not 0 < n <= 400_000_000:
        raise HttpError(400, "empty or too large")
    base = slug(stem, "song")
    with LOCK:
        os.makedirs(SONGS_DIR, exist_ok=True)
        sid, k = base, 2
        while os.path.exists(os.path.join(SONGS_DIR, sid)):
            sid, k = f"{base}-{k}", k + 1
        folder = os.path.join(SONGS_DIR, sid)
        os.makedirs(folder)
    try:
        src = os.path.join(folder, "source" + ext)
        h.receive_file(src, n)
        label = re.sub(r"[_]+", " ", stem).strip()[:80] or sid
        for args in (
            ["-c:a", "pcm_s24le", os.path.join(folder, "track.wav")],
            ["-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", os.path.join(folder, "track.m4a")],
        ):
            r = run(ffmpeg("-i", src, "-vn", "-ac", "2", "-ar", "44100", *args))
            if r.returncode != 0:
                print("song import failed", name, r.stderr, flush=True)
                raise HttpError(400, "it is damaged, or it is not really an audio file")
        with LOCK:
            write_song(
                sid,
                {
                    "version": 1,
                    "name": label,
                    "source": name,
                    "duration": 0,
                    "bpm": 120,
                    "t0": 0,
                    "sections": [{"bar": 0, "label": "Song", "kind": "section"}],
                },
            )
        return 201, analyse_song(sid, label)
    except BaseException:
        shutil.rmtree(folder, ignore_errors=True)
        raise


def put_song(h: Handler, sid: str):
    body = h.read_json()
    with LOCK:
        try:
            current = read_song(sid)
        except FileNotFoundError:
            raise HttpError(404, "no such song") from None
        write_song(sid, clean_song_patch(body, current))
        return 200, read_song(sid)


def post_song_detect(h: Handler, sid: str):
    if not os.path.isfile(os.path.join(SONGS_DIR, sid, "track.wav")):
        raise HttpError(404, "this song has no audio of its own to analyse")
    with LOCK:
        name = read_song(sid).get("name", sid)
    return 200, analyse_song(sid, name)


def delete_song(h: Handler, sid: str):
    folder = os.path.join(SONGS_DIR, sid)
    with LOCK:
        if not os.path.isdir(folder):
            raise HttpError(404, "no such song")
        move_to_trash(folder, os.path.join(SONGS_DIR, "_removed"))
        return 200, list_songs()


def get_projects(h: Handler):
    with LOCK:
        return 200, list_projects()


def get_project(h: Handler, pid: str):
    with LOCK:
        project = read_project(pid)
        h._revision = revision_of(pid)
        return 200, project


def post_project(h: Handler):
    body = h.read_json()
    sources = body.get("sources", [])
    if not isinstance(sources, list) or not all(isinstance(s, str) and s for s in sources):
        raise HttpError(400, "sources must be a list of names")
    with LOCK:
        return 201, {"id": create_project(body.get("project"), sources)}


def put_project(h: Handler, pid: str):
    project = clean_project(h.read_json(), pid)
    expected = h.headers.get("If-Match")
    with LOCK:
        if not os.path.isfile(project_path(pid)):
            raise HttpError(404, "no such project")
        if expected not in (None, ANY_REVISION, revision_of(pid)):
            raise HttpError(412, "this project was changed in another window")
        if expected == ANY_REVISION or version_due(pid):
            keep_version(pid, "")
        write_json_atomic(project_path(pid), project)
        h._revision = revision_of(pid)
        return 200, {"ok": True}


def patch_project(h: Handler, pid: str):
    name = h.read_json().get("name")
    if not isinstance(name, str) or not name.strip():
        raise HttpError(400, "a project needs a name")
    with LOCK:
        project = read_project(pid)
        project["meta"]["name"] = name.strip()
        write_json_atomic(project_path(pid), project)
        return 200, list_projects()


def post_project_duplicate(h: Handler, pid: str):
    with LOCK:
        project = read_project(pid)
        project["meta"]["name"] = f"{project['meta'].get('name', pid)} copy"
        return 201, {"id": create_project(project, [])}


def delete_project(h: Handler, pid: str):
    with LOCK:
        if not os.path.isfile(project_path(pid)):
            raise HttpError(404, "no such project")
        os.makedirs(os.path.dirname(removed_project_path(pid)), exist_ok=True)
        os.replace(project_path(pid), removed_project_path(pid))
        return 200, list_projects()


def post_project_restore(h: Handler, pid: str):
    with LOCK:
        if not os.path.isfile(removed_project_path(pid)):
            raise HttpError(404, "this project is not in the trash")
        if os.path.exists(project_path(pid)):
            raise HttpError(409, "a project with this id is already in the list")
        os.replace(removed_project_path(pid), project_path(pid))
        return 200, list_projects()


def get_versions(h: Handler, pid: str):
    with LOCK:
        return 200, list_versions(pid)


def post_version(h: Handler, pid: str):
    label = h.read_json().get("label")
    if not isinstance(label, str) or not label.strip():
        raise HttpError(400, "a version needs a name")
    with LOCK:
        if not os.path.isfile(project_path(pid)):
            raise HttpError(404, "no such project")
        keep_version(pid, label.strip())
        return 201, list_versions(pid)


def post_version_restore(h: Handler, pid: str, vid: str):
    with LOCK:
        name = read_project(pid)["meta"].get("name")
        project = clean_project(read_json_file(version_path(pid, vid), "no such version").get("project"), pid)
        project["meta"]["name"] = name
        keep_version(pid, "")
        write_json_atomic(project_path(pid), project)
        return 200, {"ok": True}


MEDIA_ID = r"([A-Za-z0-9_\-]+)"
RENDER_ID = r"([0-9a-f]{16})"
LIBRARY_SLUG = r"([a-z0-9][a-z0-9_\-]{0,40})"
VERSION_ID = r"(\d{1,16})"
ROUTES = [
    (m, re.compile(p + "$"), fn)
    for m, p, fn in [
        ("GET", r"/api/media", get_media),
        ("GET", r"/api/media/faults", get_media_faults),
        ("GET", r"/api/jobs", get_jobs),
        ("GET", r"/api/songs", get_songs),
        ("PUT", r"/frames/(\d{5})\.jpg", put_frame),
        ("POST", r"/api/renders", post_render),
        ("PUT", rf"/api/renders/{RENDER_ID}/frames/(\d+)", put_render_frame),
        ("POST", rf"/api/renders/{RENDER_ID}/finish", post_render_finish),
        ("DELETE", rf"/api/renders/{RENDER_ID}", delete_render),
        ("POST", r"/api/media/upload", post_media_upload),
        ("PATCH", rf"/api/media/{MEDIA_ID}", patch_media),
        ("DELETE", rf"/api/media/{MEDIA_ID}", delete_media),
        ("POST", rf"/api/media/{MEDIA_ID}/depth", post_media_depth),
        ("POST", rf"/api/media/{MEDIA_ID}/merge", post_media_merge),
        ("POST", rf"/api/media/{MEDIA_ID}/crop", post_media_crop),
        ("POST", r"/api/songs/upload", post_song_upload),
        ("PUT", rf"/api/songs/{LIBRARY_SLUG}", put_song),
        ("POST", rf"/api/songs/{LIBRARY_SLUG}/detect", post_song_detect),
        ("DELETE", rf"/api/songs/{LIBRARY_SLUG}", delete_song),
        ("GET", r"/api/projects", get_projects),
        ("POST", r"/api/projects", post_project),
        ("GET", rf"/api/projects/{LIBRARY_SLUG}", get_project),
        ("PUT", rf"/api/projects/{LIBRARY_SLUG}", put_project),
        ("PATCH", rf"/api/projects/{LIBRARY_SLUG}", patch_project),
        ("POST", rf"/api/projects/{LIBRARY_SLUG}/duplicate", post_project_duplicate),
        ("DELETE", rf"/api/projects/{LIBRARY_SLUG}", delete_project),
        ("POST", rf"/api/projects/{LIBRARY_SLUG}/restore", post_project_restore),
        ("GET", rf"/api/projects/{LIBRARY_SLUG}/versions", get_versions),
        ("POST", rf"/api/projects/{LIBRARY_SLUG}/versions", post_version),
        ("POST", rf"/api/projects/{LIBRARY_SLUG}/versions/{VERSION_ID}/restore", post_version_restore),
    ]
]


class Server(http.server.ThreadingHTTPServer):
    daemon_threads = True
    request_queue_size = 64
    allow_reuse_address = os.name != "nt"

    def server_bind(self):
        if os.name == "nt":
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()

    def handle_error(self, request, client_address):
        if not isinstance(sys.exc_info()[1], ConnectionError):
            super().handle_error(request, client_address)


def main() -> None:
    port = configure(sys.argv)
    for attempt in range(20):
        try:
            httpd = Server(("127.0.0.1", port), lambda *a: Handler(*a, directory=ROOT))
            break
        except OSError as e:
            if attempt == 19:
                sys.exit(f"port {port} is in use: is the studio already running? ({e})")
            time.sleep(0.5)
    for left in os.scandir(FRAMES):
        if left.is_dir() and left.name.startswith(RENDER_FOLDER):
            shutil.rmtree(left.path, ignore_errors=True)
    threading.Thread(target=depth_worker, daemon=True).start()
    print(f"studio server on http://127.0.0.1:{port}/", flush=True)
    httpd.serve_forever()


if __name__ == "__main__":
    main()
