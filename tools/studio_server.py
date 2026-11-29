"""Studio server (localhost only):
  GET    /...                          static files from the film folder (with HTTP Range for seeking)
  PUT    /frames/NNNNN.jpg             store a rendered frame
  POST   /clear                        delete all stored frames
  POST   /encode  {t0,t1,fps,name}     frames + matching audio -> renders/<name>.mp4
  GET    /api/media                    the media library (assets/media.json)
  POST   /api/media/upload?name=<file> import a photo/video into assets/media (AI depth is made in the background)
  PATCH  /api/media/<id>  {label,fx,fy} rename / reframe
  DELETE /api/media/<id>                remove from the library (files move to assets/media/_removed)
  POST   /api/media/<id>/depth         (re)make the AI depth: photos get a depth map, videos an RGB-D clip (<id>_rgbd.mp4)
  GET    /api/jobs                     AI depth job states {id: queued|running|ready|error}
Usage: python -I studio_server.py <film_dir> <frames_dir> <audio.wav> <port>
"""
import http.server
import json
import os
import queue
import re
import shutil
import struct
import subprocess
import sys
import threading
import urllib.parse
import zlib
from functools import partial

root, frames, audio, port = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2]), sys.argv[3], int(sys.argv[4])
os.makedirs(frames, exist_ok=True)
os.makedirs(os.path.join(root, "renders"), exist_ok=True)
FRAME = re.compile(r"^/frames/(\d{5})\.jpg$")
MEDIA_JSON = os.path.join(root, "assets", "media.json")
MEDIA_DIR = os.path.join(root, "assets", "media")
DEPTH_PY = os.environ.get("WYHI_DEPTH_PY", r"D:\depth-ai\venv\Scripts\python.exe")
DEPTH_TOOL = os.path.join(root, "tools", "make_depth.py")
LOCK = threading.Lock()
JOBS = {}
DEPTH_Q = queue.Queue()   # one depth job at a time (the model needs the whole GPU)
IMG_EXT = {".jpg", ".jpeg", ".png", ".webp"}
VID_EXT = {".mp4", ".mov", ".m4v", ".webm"}


def read_media():
    with open(MEDIA_JSON, encoding="utf-8") as fh:
        return json.load(fh)


def write_media(media):   # same format as the hand-maintained file: json.dump(indent=1)
    tmp = MEDIA_JSON + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(media, fh, indent=1)
    os.replace(tmp, MEDIA_JSON)


def flat_depth_png(path, v=128):   # placeholder so a new photo can be used before its AI depth map exists
    w = h = 4
    raw = b"".join(b"\x00" + bytes([v]) * w for _ in range(h))
    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
    with open(path, "wb") as fh:
        fh.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 0, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))


def depth_job(mid, src, out_dir, pid, video=False, timeout=600):
    """Photos: <id>_depth.png (+ _depthL.png). Videos: <id>_rgbd.mp4 (colour on top, AI depth below) + <id>_rgbd.json,
    which js/targets.js prefers over the plain clip. The .json is written last, so a half-made clip is never used."""
    JOBS[mid] = "running"
    try:
        if not (os.path.isfile(DEPTH_PY) and os.path.isfile(DEPTH_TOOL)):
            raise RuntimeError("depth tool not installed")
        args = ["--video", src, out_dir, pid] if video else [src, out_dir, pid]
        r = subprocess.run([DEPTH_PY, "-I", DEPTH_TOOL, *args], cwd=root, capture_output=True, text=True, timeout=timeout)
        line = (r.stdout.strip().splitlines() or ["{}"])[-1]
        res = json.loads(line)
        if r.returncode != 0 or not res.get("ok"):
            raise RuntimeError(res.get("error") or r.stderr[-300:])
        JOBS[mid] = "ready"
    except Exception as e:  # keep what works: the flat placeholder (photos) or the plain clip (videos)
        JOBS[mid] = "error"
        print("depth job failed", mid, e, flush=True)


def rgbd_base(e):
    """<dir>/<stem> of a video entry: js/targets.js loads <stem>_rgbd.mp4 / .json next to the clip"""
    return os.path.splitext(os.path.join(root, e["src"]))[0]


def queue_depth(e):
    """Queues the AI depth job for a library entry; videos take ~0.3 s per frame, so their timeout scales with length."""
    mid, src = e["id"], os.path.join(root, e["src"])
    video = e.get("type") == "video"
    if video:
        base = rgbd_base(e)
        out_dir, pid = os.path.dirname(base), os.path.basename(base)
        timeout = max(600, int(120 + 30 * float(e.get("duration") or 8)))
    else:
        out_dir, pid, timeout = MEDIA_DIR, mid, 600
    JOBS[mid] = "queued"
    DEPTH_Q.put((mid, src, out_dir, pid, video, timeout))


def public(media):
    """the library as the studio sees it: videos also say whether their RGB-D (AI depth) clip exists"""
    return [dict(e, rgbd=os.path.isfile(rgbd_base(e) + "_rgbd.json")) if e.get("type") == "video" else e for e in media]


def probe_duration(path):
    try:
        r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", path], capture_output=True, text=True, timeout=30)
        return round(float(r.stdout.strip()), 3)
    except Exception:
        return 8.0


class H(http.server.SimpleHTTPRequestHandler):
    # HTTP Range support: without it the browser cannot seek the audio/video, so the timeline "snaps back"
    def send_head(self):
        rng = self.headers.get("Range")
        path = self.translate_path(self.path)
        if not rng or not os.path.isfile(path):
            self._range_left = None
            return super().send_head()
        m = re.match(r"bytes=(\d*)-(\d*)$", rng.strip())
        if not m or (m.group(1) == "" and m.group(2) == ""):
            self._range_left = None
            return super().send_head()
        size = os.path.getsize(path)
        if m.group(1) == "":
            start, end = max(0, size - int(m.group(2))), size - 1
        else:
            start = int(m.group(1))
            end = min(int(m.group(2)) if m.group(2) else size - 1, size - 1)
        if start >= size or start > end:
            self.send_response(416); self.send_header("Content-Range", f"bytes */{size}"); self.end_headers()
            return None
        f = open(path, "rb"); f.seek(start)
        self.send_response(206)
        self.send_header("Content-Type", self.guess_type(path))
        self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.send_header("Content-Length", str(end - start + 1))
        self.end_headers()
        self._range_left = end - start + 1
        return f

    def copyfile(self, source, outputfile):
        left = getattr(self, "_range_left", None)
        try:
            if left is None:
                return super().copyfile(source, outputfile)
            while left > 0:
                buf = source.read(min(1 << 16, left))
                if not buf:
                    break
                outputfile.write(buf); left -= len(buf)
        except (ConnectionResetError, ConnectionAbortedError, BrokenPipeError):
            pass   # the browser cancelled a media request (normal while seeking)

    def _json(self, code, obj):
        b = json.dumps(obj).encode()
        self.send_response(code); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)

    def do_PUT(self):
        m = FRAME.match(self.path)
        n = int(self.headers.get("Content-Length", 0))
        if not m or n <= 0 or n > 30_000_000:
            return self._json(400, {"error": "bad frame"})
        with open(os.path.join(frames, m.group(1) + ".jpg"), "wb") as fh:
            fh.write(self.rfile.read(n))
        self._json(201, {"ok": True})

    # ---------------- media library API ----------------
    def do_GET(self):
        path = urllib.parse.urlparse(self.path).path
        if path == "/api/media":
            with LOCK:
                return self._json(200, public(read_media()))
        if path == "/api/jobs":
            return self._json(200, dict(JOBS))
        return super().do_GET()

    def do_PATCH(self):
        m = re.match(r"^/api/media/([A-Za-z0-9_\-]+)$", urllib.parse.urlparse(self.path).path)
        n = int(self.headers.get("Content-Length", 0) or 0)
        body = json.loads(self.rfile.read(n) or b"{}") if n else {}
        if not m:
            return self._json(404, {"error": "unknown"})
        with LOCK:
            media = read_media()
            e = next((x for x in media if x.get("id") == m.group(1)), None)
            if not e:
                return self._json(404, {"error": "no such media"})
            if isinstance(body.get("label"), str) and body["label"].strip():
                e["label"] = body["label"].strip()[:80]
            for k in ("fx", "fy"):
                if isinstance(body.get(k), (int, float)):
                    e[k] = max(0.0, min(1.0, float(body[k])))
            write_media(media)
            return self._json(200, {"media": public(media)})

    def do_DELETE(self):
        m = re.match(r"^/api/media/([A-Za-z0-9_\-]+)$", urllib.parse.urlparse(self.path).path)
        if not m:
            return self._json(404, {"error": "unknown"})
        mid = m.group(1)
        with LOCK:
            media = read_media()
            e = next((x for x in media if x.get("id") == mid), None)
            if not e:
                return self._json(404, {"error": "no such media"})
            trash = os.path.join(MEDIA_DIR, "_removed"); os.makedirs(trash, exist_ok=True)
            # the media file and everything made from it: depth maps, RGB-D clip, baked photo layers
            made = r"(_depth\.png|_depthL\.png|_rgbd\.mp4|_rgbd\.json|_fgL\.png|_bgL\.png|_fg\.jpg|_plate\.jpg|\.[A-Za-z0-9]+)$"
            for f in os.listdir(MEDIA_DIR):
                if re.match(re.escape(mid) + made, f):
                    shutil.move(os.path.join(MEDIA_DIR, f), os.path.join(trash, f))
            media = [x for x in media if x.get("id") != mid]
            write_media(media)
            return self._json(200, {"media": public(media)})

    def _upload(self):
        q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
        name = os.path.basename((q.get("name") or ["upload"])[0])
        stem, ext = os.path.splitext(name); ext = ext.lower()
        n = int(self.headers.get("Content-Length", 0) or 0)
        if ext not in IMG_EXT | VID_EXT:
            return self._json(400, {"error": "only photos (jpg, png, webp) and videos (mp4, mov, webm)"})
        if n <= 0 or n > 600_000_000:
            return self._json(400, {"error": "empty or too large"})
        with LOCK:
            media = read_media()
            ids = {x.get("id") for x in media}
            base = re.sub(r"[^A-Za-z0-9_\-]", "", stem.replace(" ", "_"))[:20] or "media"
            if base[0].isdigit():
                base = "m" + base
            mid, k = base, 2
            # skip ids that still have files around (a clip's _rgbd.* must never be picked up by a new upload)
            while mid in ids or any(f.startswith((mid + ".", mid + "_")) for f in os.listdir(MEDIA_DIR)):
                mid = f"{base}_{k}"; k += 1
            dst = os.path.join(MEDIA_DIR, mid + ext)
            with open(dst, "wb") as fh:
                left = n
                while left > 0:
                    buf = self.rfile.read(min(1 << 20, left))
                    if not buf:
                        break
                    fh.write(buf); left -= len(buf)
            label = re.sub(r"[_\-]+", " ", stem).strip()[:60] or mid
            if ext in IMG_EXT:
                flat_depth_png(os.path.join(MEDIA_DIR, mid + "_depth.png"))
                entry = {"id": mid, "type": "photo", "label": label, "src": f"assets/media/{mid}{ext}", "depth": f"assets/media/{mid}_depth.png", "fx": 0.5, "fy": 0.45}
            else:
                entry = {"id": mid, "type": "video", "label": label, "src": f"assets/media/{mid}{ext}", "duration": probe_duration(dst)}
            media.append(entry)
            write_media(media)
        queue_depth(entry)   # photos: depth map; videos: RGB-D clip
        return self._json(201, {"entry": entry, "media": public(media)})

    def _redepth(self, mid):   # (re)make the AI depth for a library entry, e.g. after a failed job
        with LOCK:
            e = next((x for x in read_media() if x.get("id") == mid), None)
        if not e:
            return self._json(404, {"error": "no such media"})
        if JOBS.get(mid) in ("queued", "running"):
            return self._json(409, {"error": "already being generated", "job": JOBS[mid]})
        if not os.path.isfile(os.path.join(root, e["src"])):
            return self._json(404, {"error": "the source file is missing"})
        queue_depth(e)
        return self._json(202, {"job": JOBS[mid]})

    def do_POST(self):
        path = urllib.parse.urlparse(self.path).path
        if path == "/api/media/upload":
            return self._upload()
        m = re.match(r"^/api/media/([A-Za-z0-9_\-]+)/depth$", path)
        if m:
            return self._redepth(m.group(1))
        n = int(self.headers.get("Content-Length", 0) or 0)
        body = json.loads(self.rfile.read(n) or b"{}") if n else {}
        if self.path == "/clear":
            k = 0
            for f in os.listdir(frames):
                if re.fullmatch(r"\d{5}\.jpg", f):
                    os.remove(os.path.join(frames, f)); k += 1
            return self._json(200, {"removed": k})
        if self.path == "/encode":
            t0, t1, fps = float(body["t0"]), float(body["t1"]), int(body["fps"])
            name = re.sub(r"[^A-Za-z0-9 _.\-]", "", str(body.get("name", "render")))[:80] or "render"
            out = os.path.join(root, "renders", name + ".mp4")
            cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-framerate", str(fps), "-i", os.path.join(frames, "%05d.jpg"),
                   "-ss", f"{t0:.3f}", "-t", f"{t1 - t0:.3f}", "-i", audio, "-map", "0:v", "-map", "1:a",
                   "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "256k",
                   "-shortest", "-movflags", "+faststart", out]
            r = subprocess.run(cmd, capture_output=True, text=True)
            if r.returncode != 0:
                return self._json(500, {"error": r.stderr[-800:]})
            return self._json(200, {"file": "renders/" + name + ".mp4", "path": out, "bytes": os.path.getsize(out)})
        self._json(404, {"error": "unknown"})

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("Accept-Ranges", "bytes")
        super().end_headers()

    def log_message(self, *a):
        pass


def depth_worker():
    while True:
        depth_job(*DEPTH_Q.get())


threading.Thread(target=depth_worker, daemon=True).start()
http.server.ThreadingHTTPServer(("127.0.0.1", port), partial(H, directory=root)).serve_forever()
