"""Edits the film's song on exact bar lines: repeat a run of bars to make a section longer, or undo it.

Always works from the untouched original (assets/track.original.wav, saved on the first run), so running it again
with other bars replaces the previous edit instead of stacking on it. Writes assets/track.wav (24-bit, used by
renders) and assets/track.m4a (used by the studio's preview); the studio reads the new length on its next load.

Bars are the studio's bars: bar 0 is the first downbeat at 0.36 s, 133.92 BPM (studio3/src/model/song.ts).
Every join gets a 10 ms equal-power crossfade, so there are no clicks.

  python -I tools/song_edit.py repeat --from-bar 94 --to-bar 98 --times 2   # Drop 2: play bars 94-98 two more times
  python -I tools/song_edit.py info                                          # what the current song is
  python -I tools/song_edit.py restore                                       # back to the original song

Needs ffmpeg on PATH and numpy.
"""
import argparse
import json
import os
import shutil
import subprocess
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(HERE, "..", "assets")
ORIGINAL = os.path.join(ASSETS, "track.original.wav")
WAV = os.path.join(ASSETS, "track.wav")
M4A = os.path.join(ASSETS, "track.m4a")
NOTE = os.path.join(ASSETS, "song-edit.json")

SR, CH = 44100, 2
BPM, T0 = 133.92, 0.36
BAR = 4 * 60 / BPM
XFADE = int(0.010 * SR)  # samples


def bar_sample(bar):
    return int(round((T0 + bar * BAR) * SR))


def read(path):
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", path, "-ac", str(CH), "-ar", str(SR), "-f", "s32le", "-"],
        check=True,
        capture_output=True,
    ).stdout
    return np.frombuffer(raw, dtype=np.int32).reshape(-1, CH).astype(np.float64)


def write(x, wav, m4a):
    pcm = np.clip(np.round(x), -(2**31), 2**31 - 1).astype(np.int32).tobytes()
    base = ["ffmpeg", "-v", "error", "-y", "-f", "s32le", "-ar", str(SR), "-ac", str(CH), "-i", "-"]
    subprocess.run(base + ["-c:a", "pcm_s24le", wav], input=pcm, check=True)
    subprocess.run(base + ["-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", m4a], input=pcm, check=True)


def splice(src, pieces):
    """joins [start, end) sample ranges of src; each join is an equal-power crossfade centred on the cut,
    using the audio just past the outgoing piece and just before the incoming one"""
    h = XFADE // 2
    ramp = np.linspace(0, np.pi / 2, 2 * h)[:, None]
    fade_out, fade_in = np.cos(ramp), np.sin(ramp)
    out = [src[pieces[0][0] : pieces[0][1]].copy()]
    for (_, prev_end), (start, end) in zip(pieces, pieces[1:]):
        if prev_end + h > len(src) or start - h < 0:
            sys.exit("a cut is too close to the start or end of the song for a crossfade")
        out[-1] = out[-1][:-h]
        blend = src[prev_end - h : prev_end + h] * fade_out + src[start - h : start + h] * fade_in
        out.append(blend)
        out.append(src[start + h : end])
    return np.concatenate(out)


def ensure_original():
    if not os.path.exists(ORIGINAL):
        shutil.copy2(WAV, ORIGINAL)
        print(f"saved the original song as {os.path.relpath(ORIGINAL)}")


def cmd_repeat(a):
    if a.to_bar <= a.from_bar or a.times < 1:
        sys.exit("--to-bar must be after --from-bar, and --times at least 1")
    ensure_original()
    src = read(ORIGINAL)
    s0, s1 = bar_sample(a.from_bar), bar_sample(a.to_bar)
    if s1 > len(src):
        sys.exit(f"bar {a.to_bar} is past the end of the song ({(len(src) / SR - T0) / BAR:.2f} bars)")
    # play up to the end of the run, the run again `times` times, then the rest of the song
    pieces = [(0, s1)] + [(s0, s1)] * a.times + [(s1, len(src))]
    out = splice(src, pieces)
    write(out, WAV, M4A)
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
    with open(NOTE, "w", encoding="utf-8") as f:
        json.dump(note, f, indent=1)
    print(
        f"bars {a.from_bar}-{a.to_bar} now play {a.times + 1}x: +{added} bars, "
        f"{len(src) / SR:.2f} s -> {len(out) / SR:.2f} s (ends at bar {(len(out) / SR - T0) / BAR:.2f}). "
        "Reload the studio (F5) to use it."
    )


def cmd_restore(_):
    if not os.path.exists(ORIGINAL):
        sys.exit("the song has not been edited (no track.original.wav)")
    write(read(ORIGINAL), WAV, M4A)
    if os.path.exists(NOTE):
        os.remove(NOTE)
    print("restored the original song. Reload the studio (F5) to use it.")


def cmd_info(_):
    sec = len(read(WAV)) / SR
    print(f"track.wav: {sec:.2f} s, ends at bar {(sec - T0) / BAR:.2f}")
    if os.path.exists(NOTE):
        with open(NOTE, encoding="utf-8") as f:
            print("current edit:", json.load(f))
    else:
        print("current edit: none (original song)")


def main():
    p = argparse.ArgumentParser(description="Edit the film's song on bar lines.")
    sub = p.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("repeat", help="play a run of bars again, right after itself")
    r.add_argument("--from-bar", type=float, required=True)
    r.add_argument("--to-bar", type=float, required=True)
    r.add_argument("--times", type=int, default=1, help="extra plays of the run (default 1)")
    r.set_defaults(fn=cmd_repeat)
    sub.add_parser("restore", help="go back to the original song").set_defaults(fn=cmd_restore)
    sub.add_parser("info", help="show the current song length and edit").set_defaults(fn=cmd_info)
    a = p.parse_args()
    a.fn(a)


if __name__ == "__main__":
    main()
