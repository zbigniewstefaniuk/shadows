"""Studio server (localhost only):
  GET    /...                          static files from the film folder (with HTTP Range for seeking)
  PUT    /frames/NNNNN.jpg             store a rendered frame
  POST   /clear                        delete all stored frames
  POST   /encode  {t0,t1,fps,name,fade?} frames + matching audio -> renders/<name>.mp4 (fade: [start s, length s] song time)
  POST   /master/start {w,h,fps,t0,t1,name,fade?}  starts a ProRes 422 HQ master (renders/<name>.mov, 10-bit, BT.709)
  PUT    /master/frame                 one raw rgb48le frame (w*h*6 bytes), streamed straight into ffmpeg
  POST   /master/finish {delivery}     closes the master, then makes an H.264 delivery file from it (renders/<name>.mp4)
  POST   /master/abort                 stops a master render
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
import math
import os
import queue
import re
import shutil
import struct
import subprocess
import sys
import tempfile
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
    finally:
        with LOCK:   # removed from the library while its depth was being made: the new files follow it to _removed
            if not any(x.get("id") == mid for x in read_media()):
                trash_files(mid)
                JOBS.pop(mid, None)


# the media file and everything made from it: depth maps, RGB-D clip, baked photo layers
MADE_FROM = r"(_depth\.png|_depthL\.png|_rgbd\.mp4|_rgbd\.json|_fgL\.png|_bgL\.png|_fg\.jpg|_plate\.jpg|\.[A-Za-z0-9]+)$"


def trash_files(mid):
    """moves a media item's files to assets/media/_removed (nothing is deleted)"""
    trash = os.path.join(MEDIA_DIR, "_removed")
    os.makedirs(trash, exist_ok=True)
    for f in os.listdir(MEDIA_DIR):
        if re.match(re.escape(mid) + MADE_FROM, f):
            shutil.move(os.path.join(MEDIA_DIR, f), os.path.join(trash, f))


# ---------------- ProRes master: 16-bit frames streamed into one ffmpeg process per render ----------------
MASTER = {}          # proc, w, h, frames, out, delivery args, log
MASTER_LOCK = threading.Lock()
# RGB → BT.709 video, with all three colour tags set on the frames (encoder options alone leave primaries/transfer unset)
TAG709 = "setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv"
TO709 = "scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int," + TAG709


def master_kill(partial=True):
    """stops the master's ffmpeg; a stopped or failed render's half-written .mov is deleted"""
    p = MASTER.get("proc")
    if p and p.poll() is None:
        try:
            p.stdin.close()
        except Exception:
            pass
        p.kill()
        p.wait()
    log = MASTER.get("log")
    if log:
        log.close()
    out = MASTER.get("out")
    if partial and out and os.path.isfile(out):
        try:
            os.remove(out)
        except OSError:
            pass
    MASTER.clear()


def fade_args(body, t0):
    """optional song fade-out, "fade": [start s, length s] in song time -> a linear volume ramp on the render's audio.
    A volume expression rather than afade, so a render that starts inside the fade is still exact."""
    f = body.get("fade")
    if not (isinstance(f, (list, tuple)) and len(f) == 2):
        return []
    try:
        start, length = float(f[0]), float(f[1])
    except (TypeError, ValueError):
        return []
    if not (length > 0 and math.isfinite(start) and math.isfinite(length)):
        return []
    s = start - t0   # the render's audio starts at song time t0
    return ["-af", f"volume='if(lt(t,{s:.4f}),1,max(0,1-(t-{s:.4f})/{length:.4f}))':eval=frame"]


# ---------------- song library: assets/songs/<id>/ {song.json, track.wav, track.m4a, source.*} ----------------
# 'wyhi' is the film's own song: its audio stays at assets/track.wav / .m4a (tools/song_edit.py edits it there).
SONGS_DIR = os.path.join(root, "assets", "songs")
SONG_ID = re.compile(r"^[a-z0-9][a-z0-9_\-]{0,40}$")
AUDIO_EXT = {".wav", ".mp3", ".m4a", ".aac", ".flac", ".aif", ".aiff", ".ogg", ".opus"}
KINDS = {"intro", "section", "build", "gap", "drop", "breakdown", "outro"}
ANALYSE_PY = os.path.join(root, "tools", "song_analyse.py")


def song_audio(sid, preview=False):
    """the render (wav) or preview (m4a) file of a song; unknown ids and 'wyhi' use the film's own song"""
    ext = ".m4a" if preview else ".wav"
    if sid and sid != "wyhi" and SONG_ID.match(str(sid)):
        p = os.path.join(SONGS_DIR, sid, "track" + ext)
        if os.path.isfile(p):
            return p
    return os.path.join(root, "assets", "track" + ext) if preview else audio


def read_song(sid):
    with open(os.path.join(SONGS_DIR, sid, "song.json"), encoding="utf-8") as fh:
        m = json.load(fh)
    m["id"] = sid
    m["audio"] = "/assets/track.m4a" if sid == "wyhi" else f"/assets/songs/{sid}/track.m4a"
    return m


def list_songs():
    out = []
    if os.path.isdir(SONGS_DIR):
        for sid in sorted(os.listdir(SONGS_DIR)):
            if SONG_ID.match(sid) and os.path.isfile(os.path.join(SONGS_DIR, sid, "song.json")):
                try:
                    out.append(read_song(sid))
                except (OSError, ValueError):
                    pass
    return sorted(out, key=lambda m: (m["id"] != "wyhi", str(m.get("name", "")).lower()))


def write_song(sid, m):
    keep = {k: m[k] for k in ("version", "name", "duration", "bpm", "t0", "sections", "confidence", "source") if k in m}
    tmp = os.path.join(SONGS_DIR, sid, "song.json.tmp")
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(keep, fh, indent=1)
    os.replace(tmp, os.path.join(SONGS_DIR, sid, "song.json"))


def clean_song_patch(body, current):
    """validates a Song panel correction; raises ValueError with a readable message"""
    m = dict(current)
    if "name" in body:
        name = str(body["name"]).strip()[:80]
        if name:
            m["name"] = name
    if "bpm" in body:
        bpm = float(body["bpm"])
        if not 60 <= bpm <= 220:
            raise ValueError("tempo must be 60-220 BPM")
        m["bpm"] = round(bpm, 3)
    if "t0" in body:
        t0 = float(body["t0"])
        if not 0 <= t0 < 30:
            raise ValueError("the first downbeat must be within the first 30 s")
        m["t0"] = round(t0, 4)
    if "sections" in body:
        secs = []
        for s in body["sections"]:
            kind = str(s.get("kind", "section"))
            if kind not in KINDS:
                raise ValueError(f"unknown section kind: {kind}")
            secs.append({"bar": float(s["bar"]), "label": str(s.get("label", "")).strip()[:40] or kind.title(), "kind": kind})
        if not secs:
            raise ValueError("a song needs at least one section")
        m["sections"] = sorted(secs, key=lambda s: s["bar"])
    return m


def analyse_song(sid, name):
    """runs tools/song_analyse.py on the song's wav and stores the map; returns the map"""
    folder = os.path.join(SONGS_DIR, sid)
    out = os.path.join(folder, "song.detected.json")
    r = subprocess.run([sys.executable, "-I", ANALYSE_PY, os.path.join(folder, "track.wav"), out, "--name", name],
                       capture_output=True, text=True, timeout=300)
    if r.returncode != 0:
        raise RuntimeError("analysing the song failed: " + (r.stderr or r.stdout)[-600:])
    with open(out, encoding="utf-8") as fh:
        m = json.load(fh)
    old = {}
    if os.path.isfile(os.path.join(folder, "song.json")):
        old = read_song(sid)
    if old.get("source"):
        m["source"] = old["source"]
    write_song(sid, m)
    return read_song(sid)


def master_start(body):
    w, h, fps = int(body["w"]), int(body["h"]), int(body["fps"])
    t0, t1 = float(body["t0"]), float(body["t1"])
    name = re.sub(r"[^A-Za-z0-9 _.\-]", "", str(body.get("name", "master")))[:80] or "master"
    frames_n = max(1, round((t1 - t0) * fps))
    # ProRes 422 HQ is about 0.95 MB per 1080x1920 frame; keep 2 GB spare for the delivery file
    need = frames_n * 0.95e6 * (w * h) / (1080 * 1920) + 2e9
    free = shutil.disk_usage(os.path.join(root, "renders")).free
    if free < need:
        raise RuntimeError(f"not enough disk space: the master needs about {need / 1e9:.1f} GB, {free / 1e9:.1f} GB is free")
    out = os.path.join(root, "renders", name + ".mov")
    log = tempfile.TemporaryFile()
    cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
           "-f", "rawvideo", "-pix_fmt", "rgb48le", "-s", f"{w}x{h}", "-r", str(fps), "-i", "-",
           "-ss", f"{t0:.3f}", "-t", f"{t1 - t0:.3f}", "-i", song_audio(body.get("song")), "-map", "0:v", "-map", "1:a",
           "-vf", TO709,
           "-c:v", "prores_ks", "-profile:v", "3", "-pix_fmt", "yuv422p10le", "-vendor", "apl0",
           *fade_args(body, t0), "-c:a", "pcm_s16le", "-shortest", out]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=log)
    MASTER.update(proc=proc, w=w, h=h, frames=0, total=frames_n, out=out, name=name, log=log)
    return {"ok": True, "out": out, "frames": frames_n, "estimate_gb": round(need / 1e9, 1)}


def master_error():
    log = MASTER.get("log")
    if not log:
        return "ffmpeg stopped"
    log.seek(0)
    return log.read().decode(errors="replace")[-800:] or "ffmpeg stopped"


def master_finish(body):
    p = MASTER.get("proc")
    if not p:
        raise RuntimeError("no master render is running")
    p.stdin.close()
    if p.wait() != 0:
        err = master_error()
        master_kill()
        raise RuntimeError(err)
    out, name = MASTER["out"], MASTER["name"]
    master_kill(partial=False)   # finished: keep it
    res = {"path": out, "bytes": os.path.getsize(out)}
    if body.get("delivery", True):   # an H.264 file for posting, made from the master
        mp4 = os.path.join(root, "renders", name + ".mp4")
        cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", out,
               "-vf", "scale=out_color_matrix=bt709:out_range=tv:in_color_matrix=bt709:in_range=tv," + TAG709,
               "-c:v", "libx264", "-preset", "slow", "-crf", "14", "-pix_fmt", "yuv420p",
               "-c:a", "aac", "-b:a", "320k", "-movflags", "+faststart", mp4]
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode != 0:
            res["delivery_error"] = r.stderr[-500:]
        else:
            res["delivery"] = mp4
    return res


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
        out_dir, pid, timeout = MEDIA_DIR, mid, 1200   # depth + baked layers; slower while other GPU work runs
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
        m = re.match(r"^/api/songs/([a-z0-9_\-]+)$", urllib.parse.urlparse(self.path).path)
        if m and SONG_ID.match(m.group(1)):
            return self.do_PUT_song(m.group(1))
        if self.path == "/master/frame":
            return self._master_frame()
        m = FRAME.match(self.path)
        n = int(self.headers.get("Content-Length", 0))
        if not m or n <= 0 or n > 30_000_000:
            return self._json(400, {"error": "bad frame"})
        with open(os.path.join(frames, m.group(1) + ".jpg"), "wb") as fh:
            fh.write(self.rfile.read(n))
        self._json(201, {"ok": True})

    def _master_frame(self):
        n = int(self.headers.get("Content-Length", 0) or 0)
        with MASTER_LOCK:
            p = MASTER.get("proc")
            if not p:
                return self._json(409, {"error": "no master render is running"})
            if n != MASTER["w"] * MASTER["h"] * 6:
                return self._json(400, {"error": f"a frame must be {MASTER['w']}x{MASTER['h']} rgb48 ({MASTER['w'] * MASTER['h'] * 6} bytes)"})
            try:
                left = n
                while left > 0:
                    buf = self.rfile.read(min(1 << 20, left))
                    if not buf:
                        raise RuntimeError("the frame upload was cut short")
                    p.stdin.write(buf)
                    left -= len(buf)
            except Exception as e:
                err = master_error() if p.poll() is not None else str(e)
                master_kill()
                return self._json(500, {"error": err})
            MASTER["frames"] += 1
            return self._json(201, {"frames": MASTER["frames"]})

    # ---------------- media library API ----------------
    def do_GET(self):
        path = urllib.parse.urlparse(self.path).path
        if path == "/api/media":
            with LOCK:
                return self._json(200, public(read_media()))
        if path == "/api/jobs":
            return self._json(200, dict(JOBS))
        if path == "/api/songs":
            with LOCK:
                return self._json(200, list_songs())
        return super().do_GET()

    def do_PUT_song(self, sid):
        n = int(self.headers.get("Content-Length", 0) or 0)
        try:
            body = json.loads(self.rfile.read(n) or b"{}") if n else {}
            with LOCK:
                m = clean_song_patch(body, read_song(sid))
                write_song(sid, m)
                return self._json(200, read_song(sid))
        except FileNotFoundError:
            return self._json(404, {"error": "no such song"})
        except (ValueError, TypeError, KeyError) as e:
            return self._json(400, {"error": str(e)})

    def _song_upload(self):
        q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
        name = os.path.basename((q.get("name") or ["song"])[0])
        stem, ext = os.path.splitext(name); ext = ext.lower()
        n = int(self.headers.get("Content-Length", 0) or 0)
        if ext not in AUDIO_EXT:
            return self._json(400, {"error": "only audio files (wav, mp3, m4a, flac, aiff, ogg)"})
        if n <= 0 or n > 400_000_000:
            return self._json(400, {"error": "empty or too large"})
        with LOCK:
            os.makedirs(SONGS_DIR, exist_ok=True)
            # "John Summit - WITH ME (Flip)" -> "john-summit-with-me-flip", cut at a word break
            base = re.sub(r"[^a-z0-9]+", "-", stem.lower()).strip("-") or "song"
            if len(base) > 32:
                base = base[:32].rsplit("-", 1)[0] or base[:32]
            sid, k = base, 2
            while os.path.exists(os.path.join(SONGS_DIR, sid)) or sid == "wyhi":
                sid = f"{base}-{k}"; k += 1
            folder = os.path.join(SONGS_DIR, sid)
            os.makedirs(folder)
        src = os.path.join(folder, "source" + ext)
        with open(src, "wb") as fh:
            left = n
            while left > 0:
                buf = self.rfile.read(min(1 << 20, left))
                if not buf:
                    break
                fh.write(buf); left -= len(buf)
        label = re.sub(r"[_]+", " ", stem).strip()[:80] or sid
        try:
            for args in (["-c:a", "pcm_s24le", os.path.join(folder, "track.wav")],
                         ["-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", os.path.join(folder, "track.m4a")]):
                r = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-vn", "-ac", "2", "-ar", "44100", *args],
                                   capture_output=True, text=True)
                if r.returncode != 0:
                    raise RuntimeError("could not read this audio file: " + r.stderr[-400:])
            write_song(sid, {"version": 1, "name": label, "source": name, "duration": 0, "bpm": 120, "t0": 0,
                             "sections": [{"bar": 0, "label": "Song", "kind": "section"}]})
            m = analyse_song(sid, label)
        except Exception as e:
            shutil.rmtree(folder, ignore_errors=True)
            return self._json(500, {"error": str(e)})
        return self._json(201, m)

    def _song_redetect(self, sid):
        if not os.path.isfile(os.path.join(SONGS_DIR, sid, "track.wav")):
            return self._json(404, {"error": "this song has no audio of its own to analyse"})
        try:
            with LOCK:
                name = read_song(sid).get("name", sid)
            return self._json(200, analyse_song(sid, name))
        except Exception as e:
            return self._json(500, {"error": str(e)})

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
        s = re.match(r"^/api/songs/([a-z0-9_\-]+)$", urllib.parse.urlparse(self.path).path)
        if s and SONG_ID.match(s.group(1)):
            sid = s.group(1)
            folder = os.path.join(SONGS_DIR, sid)
            if sid == "wyhi" or not os.path.isdir(folder):
                return self._json(400 if sid == "wyhi" else 404, {"error": "the film's own song can't be removed" if sid == "wyhi" else "no such song"})
            with LOCK:   # into assets/songs/_removed, like removed media: nothing is lost by accident
                dst = os.path.join(SONGS_DIR, "_removed", sid)
                shutil.rmtree(dst, ignore_errors=True)
                os.makedirs(os.path.dirname(dst), exist_ok=True)
                shutil.move(folder, dst)
                return self._json(200, list_songs())
        m = re.match(r"^/api/media/([A-Za-z0-9_\-]+)$", urllib.parse.urlparse(self.path).path)
        if not m:
            return self._json(404, {"error": "unknown"})
        mid = m.group(1)
        with LOCK:
            media = read_media()
            e = next((x for x in media if x.get("id") == mid), None)
            if not e:
                return self._json(404, {"error": "no such media"})
            trash_files(mid)
            media = [x for x in media if x.get("id") != mid]
            write_media(media)
            if JOBS.get(mid) in ("ready", "error"):
                JOBS.pop(mid, None)   # a queued/running job cleans up after itself when it ends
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
        if path == "/api/songs/upload":
            return self._song_upload()
        m = re.match(r"^/api/songs/([a-z0-9_\-]+)/detect$", path)
        if m and SONG_ID.match(m.group(1)):
            return self._song_redetect(m.group(1))
        m = re.match(r"^/api/media/([A-Za-z0-9_\-]+)/depth$", path)
        if m:
            return self._redepth(m.group(1))
        n = int(self.headers.get("Content-Length", 0) or 0)
        body = json.loads(self.rfile.read(n) or b"{}") if n else {}
        if self.path in ("/master/start", "/master/finish", "/master/abort"):
            with MASTER_LOCK:
                try:
                    if self.path == "/master/start":
                        master_kill()
                        return self._json(200, master_start(body))
                    if self.path == "/master/finish":
                        return self._json(200, master_finish(body))
                    master_kill()
                    return self._json(200, {"ok": True})
                except Exception as e:
                    master_kill()
                    return self._json(500, {"error": str(e)})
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
                   "-ss", f"{t0:.3f}", "-t", f"{t1 - t0:.3f}", "-i", song_audio(body.get("song")), "-map", "0:v", "-map", "1:a",
                   "-vf", TO709,
                   "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-pix_fmt", "yuv420p",
                   *fade_args(body, t0), "-c:a", "aac", "-b:a", "256k",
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
