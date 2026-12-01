import argparse
import itertools
import json
import os
import re
import shutil
import subprocess
import sys
from dataclasses import dataclass

import numpy as np

SONGS_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "songs")
SONG_ID = re.compile(r"^[a-z0-9][a-z0-9_\-]{0,40}$")
META = "song.json"
ORIGINAL = "track.original.wav"
WAV = "track.wav"
M4A = "track.m4a"
NOTE = "song-edit.json"
DEFAULT_BEATS_PER_BAR = 4
SR = 44100
CH = 2
XFADE_SAMPLES = int(0.010 * SR)
DESCRIPTION = (
    "Edit a library song on exact bar lines: repeat a run of bars, or go back to the original. "
    "Always starts from the untouched original (track.original.wav, saved on the first run), so a new edit "
    "replaces the previous one. Joins get a 10 ms equal-power crossfade. Bars are the studio's bars, read "
    "from the song's song.json. Needs ffmpeg on PATH and numpy."
)


@dataclass(frozen=True)
class Song:
    folder: str
    bpm: float
    t0: float
    beats_per_bar: int

    @property
    def bar_seconds(self) -> float:
        return self.beats_per_bar * 60 / self.bpm

    def path(self, name: str) -> str:
        return os.path.join(self.folder, name)

    def bar_sample(self, bar: float) -> int:
        return round((self.t0 + bar * self.bar_seconds) * SR)

    def bar_at(self, seconds: float) -> float:
        return (seconds - self.t0) / self.bar_seconds


def read_meta(folder: str) -> dict:
    with open(os.path.join(folder, META), encoding="utf-8") as fh:
        return json.load(fh)


def open_song(sid: str) -> Song:
    folder = os.path.join(SONGS_DIR, sid)
    if not (SONG_ID.match(sid) and os.path.isfile(os.path.join(folder, META))):
        sys.exit(f"no such song: {sid} (expected {os.path.relpath(os.path.join(folder, META))})")
    meta = read_meta(folder)
    return Song(folder, float(meta["bpm"]), float(meta["t0"]), int(meta.get("beatsPerBar", DEFAULT_BEATS_PER_BAR)))


def save_duration(song: Song, seconds: float) -> None:
    meta = read_meta(song.folder)
    meta["duration"] = round(seconds, 3)
    tmp = song.path(META + ".tmp")
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(meta, fh, indent=1, ensure_ascii=False)
    os.replace(tmp, song.path(META))


def read(path: str) -> np.ndarray:
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", path, "-ac", str(CH), "-ar", str(SR), "-f", "s32le", "-"],
        check=True,
        capture_output=True,
    ).stdout
    return np.frombuffer(raw, dtype=np.int32).reshape(-1, CH).astype(np.float64)


def write(song: Song, samples: np.ndarray) -> None:
    pcm = np.clip(np.round(samples), -(2**31), 2**31 - 1).astype(np.int32).tobytes()
    base = ["ffmpeg", "-v", "error", "-y", "-f", "s32le", "-ar", str(SR), "-ac", str(CH), "-i", "-"]
    subprocess.run([*base, "-c:a", "pcm_s24le", song.path(WAV)], input=pcm, check=True)
    subprocess.run(
        [*base, "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", song.path(M4A)], input=pcm, check=True
    )
    save_duration(song, len(samples) / SR)


def splice(src: np.ndarray, pieces: list[tuple[int, int]]) -> np.ndarray:
    half = XFADE_SAMPLES // 2
    ramp = np.linspace(0, np.pi / 2, 2 * half)[:, None]
    fade_out = np.cos(ramp)
    fade_in = np.sin(ramp)
    out = [src[pieces[0][0] : pieces[0][1]].copy()]
    for (_, prev_end), (start, end) in itertools.pairwise(pieces):
        if prev_end + half > len(src) or start - half < 0:
            sys.exit("a cut is too close to the start or end of the song for a crossfade")
        out[-1] = out[-1][:-half]
        out.append(src[prev_end - half : prev_end + half] * fade_out + src[start - half : start + half] * fade_in)
        out.append(src[start + half : end])
    return np.concatenate(out)


def ensure_original(song: Song) -> None:
    if not os.path.exists(song.path(ORIGINAL)):
        shutil.copy2(song.path(WAV), song.path(ORIGINAL))
        print(f"saved the original song as {os.path.relpath(song.path(ORIGINAL))}")


def cmd_repeat(song: Song, a: argparse.Namespace) -> None:
    if a.to_bar <= a.from_bar or a.times < 1:
        sys.exit("--to-bar must be after --from-bar, and --times at least 1")
    ensure_original(song)
    src = read(song.path(ORIGINAL))
    run_start = song.bar_sample(a.from_bar)
    run_end = song.bar_sample(a.to_bar)
    if run_end > len(src):
        sys.exit(f"bar {a.to_bar} is past the end of the song ({song.bar_at(len(src) / SR):.2f} bars)")
    out = splice(src, [(0, run_end), *[(run_start, run_end)] * a.times, (run_end, len(src))])
    write(song, out)
    added = (a.to_bar - a.from_bar) * a.times
    note = {
        "edit": "repeat",
        "from_bar": a.from_bar,
        "to_bar": a.to_bar,
        "times": a.times,
        "bars_added": added,
        "original_seconds": round(len(src) / SR, 3),
        "seconds": round(len(out) / SR, 3),
    }
    with open(song.path(NOTE), "w", encoding="utf-8") as fh:
        json.dump(note, fh, indent=1)
    print(
        f"bars {a.from_bar}-{a.to_bar} now play {a.times + 1}x: +{added} bars, "
        f"{len(src) / SR:.2f} s -> {len(out) / SR:.2f} s (ends at bar {song.bar_at(len(out) / SR):.2f}). "
        "Reload the studio (F5) to use it."
    )


def cmd_restore(song: Song, _: argparse.Namespace) -> None:
    if not os.path.exists(song.path(ORIGINAL)):
        sys.exit(f"the song has not been edited (no {ORIGINAL})")
    write(song, read(song.path(ORIGINAL)))
    if os.path.exists(song.path(NOTE)):
        os.remove(song.path(NOTE))
    print("restored the original song. Reload the studio (F5) to use it.")


def cmd_info(song: Song, _: argparse.Namespace) -> None:
    seconds = len(read(song.path(WAV))) / SR
    print(f"{WAV}: {seconds:.2f} s, ends at bar {song.bar_at(seconds):.2f}")
    if os.path.exists(song.path(NOTE)):
        with open(song.path(NOTE), encoding="utf-8") as fh:
            print("current edit:", json.load(fh))
    else:
        print("current edit: none (original song)")


def main() -> None:
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("--song", required=True, help="the song's folder in assets/songs, e.g. wyhi")
    p = argparse.ArgumentParser(description=DESCRIPTION)
    sub = p.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("repeat", parents=[common], help="play a run of bars again, right after itself")
    r.add_argument("--from-bar", type=float, required=True)
    r.add_argument("--to-bar", type=float, required=True)
    r.add_argument("--times", type=int, default=1, help="extra plays of the run (default 1)")
    r.set_defaults(fn=cmd_repeat)
    sub.add_parser("restore", parents=[common], help="go back to the original song").set_defaults(fn=cmd_restore)
    sub.add_parser("info", parents=[common], help="show the song length and its edit").set_defaults(fn=cmd_info)
    a = p.parse_args()
    a.fn(open_song(a.song), a)


if __name__ == "__main__":
    main()
