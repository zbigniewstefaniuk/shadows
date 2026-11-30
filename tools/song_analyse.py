"""Finds a dance track's tempo, bar grid and sections (intro, drops, breakdowns, builds...) for the studio.

  python -I tools/song_analyse.py <audio> <out.json> [--name "Display name"]

Reads wav/mp3/m4a/flac/aiff through ffmpeg (must be on PATH); needs only numpy. Assumes a constant tempo in 4/4
(DAW-produced dance music, 100-150 BPM after folding).

How it works
  1. Tempo: autocorrelation of a log spectral-flux onset envelope (86 frames/s), folded into 100-150 BPM, then refined
     to 0.001 BPM by maximising how peaky the onsets are when folded at the beat period over the whole song.
  2. Beat phase: high-frequency (>2 kHz) attacks folded at the beat period at 1 ms resolution. Of the two eighth-note
     candidates (beat / off-beat), the beat is the one with the stronger high attacks and more 30-150 Hz (kick)
     energy in the quarter-beat after it.
  3. Downbeat (which beat is "1"): structural changes (bar-scale spectral novelty peaks, counted on the beat they
     fall in) and bass-line/harmony changes between consecutive beats both happen on downbeats.
  4. Sections: per-bar low/mid/high band levels; 4-bar median novelty on the 4/8-bar phrase grid (phrase offset found
     from the novelty itself) gives the boundaries; each segment gets a kind from its bass/energy levels; gaps and
     builds are found right before drops at bar resolution.
"""
import argparse
import json
import os
import subprocess
import sys
import time

import numpy as np

SR = 22050
NFFT = 2048
HOP = 256
FPS = SR / HOP  # ~86.13 frames/s; STFT frame n is centred at n / FPS


class Fail(Exception):
    pass


# ---------------------------------------------------------------------------------------------- audio

def decode(path):
    if not os.path.isfile(path):
        raise Fail(f"no such file: {path}")
    try:
        p = subprocess.run(
            ["ffmpeg", "-v", "error", "-nostdin", "-i", path, "-vn", "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
            capture_output=True,
        )
    except FileNotFoundError:
        raise Fail("ffmpeg was not found on PATH")
    if p.returncode != 0:
        msg = p.stderr.decode("utf-8", "replace").strip().splitlines()
        raise Fail("ffmpeg could not decode the file: " + (msg[-1] if msg else f"exit code {p.returncode}"))
    x = np.frombuffer(p.stdout, dtype=np.float32)
    if x.size < SR * 20:
        raise Fail("the audio is shorter than 20 s (or empty); nothing to analyse")
    if not np.isfinite(x).all() or np.abs(x).max() < 1e-5:
        raise Fail("the audio is silent or invalid")
    return x


def band_matrix(freqs, edges):
    """(bins x bands) 0/1 matrix summing FFT bins into [lo, hi) bands (a band narrower than a bin gets the nearest)"""
    m = np.zeros((freqs.size, len(edges) - 1), np.float32)
    for i in range(len(edges) - 1):
        sel = (freqs >= edges[i]) & (freqs < edges[i + 1])
        if not sel.any():
            c = 0.5 * (edges[i] + edges[i + 1])
            sel = np.arange(freqs.size) == int(np.argmin(np.abs(freqs - c)))
        m[sel, i] = 1
    return m


def stft_features(x):
    """per STFT frame: power in 64 log-spaced bands (30 Hz - 11 kHz), power in low/mid/high (30-150, 150-2k, 2k-11k),
    and the magnitude spectrum below 500 Hz (for bass-line changes)"""
    pad = np.concatenate([np.zeros(NFFT // 2, np.float32), x, np.zeros(NFFT // 2, np.float32)])
    n = 1 + (pad.size - NFFT) // HOP
    win = np.hanning(NFFT).astype(np.float32)
    freqs = np.fft.rfftfreq(NFFT, 1 / SR)
    M = np.concatenate([band_matrix(freqs, np.geomspace(30, 11000, 65)),
                        band_matrix(freqs, [30, 150, 2000, 11000])], axis=1)
    lo_bins = np.flatnonzero((freqs >= 30) & (freqs < 500))
    bands = np.empty((n, M.shape[1]), np.float32)
    lowspec = np.empty((n, lo_bins.size), np.float32)
    frames = np.lib.stride_tricks.sliding_window_view(pad, NFFT)[::HOP]
    step = 2048
    for i in range(0, n, step):
        mag = np.abs(np.fft.rfft(frames[i:i + step] * win, axis=1)).astype(np.float32)
        lowspec[i:i + step] = mag[:, lo_bins]
        bands[i:i + step] = (mag * mag) @ M
    return bands[:, :64], bands[:, 64:], lowspec, freqs[lo_bins]


def band_signals(x):
    """time-domain high (>2 kHz) and low (30-150 Hz) parts of the signal (brick-wall FFT filter)"""
    n = 1 << int(np.ceil(np.log2(x.size)))
    X = np.fft.rfft(x.astype(np.float64), n)
    f = np.fft.rfftfreq(n, 1 / SR)
    hi = np.fft.irfft(X * (f >= 2000), n)[:x.size]
    lo = np.fft.irfft(X * ((f >= 30) & (f < 150)), n)[:x.size]
    return hi, lo


# ---------------------------------------------------------------------------------------------- tempo / beats

def onset_envelope(bands):
    L = 10 * np.log10(bands + 1e-10)
    L = np.maximum(L, L.max() - 80)
    flux = np.concatenate([[0], np.maximum(0, np.diff(L, axis=0)).mean(axis=1)])
    k = int(FPS)  # remove the slow trend (1 s) so loud parts don't dominate
    return np.maximum(0, flux - np.convolve(flux, np.ones(k) / k, mode="same"))


def tempo_autocorr(env):
    e = env - env.mean()
    n = e.size
    f = np.fft.rfft(e, 2 * n)
    ac = np.fft.irfft(f * np.conj(f))[:n]
    ac /= ac[0] + 1e-12
    # dance music is searched in 100-150 BPM (a 70-100 or 150-180 BPM pulse folds into it); a beat period also
    # correlates at 2 and 4 beats (bars), which favours the true beat over 3:2 or 4:3 relatives
    lags = np.arange(int(FPS * 60 / 150), int(FPS * 60 / 100) + 2)
    lin = np.arange(n)

    def acf(l):
        return np.interp(l, lin, ac)

    score = np.array([acf(l) + 0.5 * acf(2 * l) + 0.25 * acf(4 * l) + 0.25 * acf(l / 2) for l in lags])
    l = int(lags[int(np.argmax(score))])
    a, b, c = ac[l - 1], ac[l], ac[l + 1]
    d = 0.5 * (a - c) / (a - 2 * b + c) if (a - 2 * b + c) < 0 else 0.0
    return 60 * FPS / (l + d)


def fold(t, w, period, nbins):
    return np.bincount((np.mod(t, period) / period * nbins).astype(int) % nbins, weights=w, minlength=nbins)


def circ_smooth(h, width):
    k = np.hanning(width + 2)[1:-1]
    k = np.roll(np.concatenate([k, np.zeros(h.size - k.size)]), -(width // 2))
    return np.real(np.fft.ifft(np.fft.fft(h) * np.fft.fft(k)))


def comb_score(t, env, period, nbins=96):
    h = circ_smooth(fold(t, env, period, nbins), 5)
    return h.max() / (h.mean() + 1e-12)


def refine_tempo(env, bpm0):
    t = np.arange(env.size) / FPS
    best_bpm, best = bpm0, -1.0
    for span, step in ((3.0, 0.02), (0.05, 0.001)):
        center = best_bpm
        for bpm in np.arange(center - span, center + span + step / 2, step):
            s = comb_score(t, env, 60 / bpm)
            if s > best:
                best, best_bpm = s, bpm
    return best_bpm, best


def attack_envelope(y, win, hop=32):
    """rise of log energy (attacks), timed at the window's trailing edge, i.e. when an attack enters the window"""
    c = np.concatenate([[0.0], np.cumsum(y.astype(np.float64) ** 2)])
    starts = np.arange(0, y.size - win, hop)
    L = 10 * np.log10((c[starts + win] - c[starts]) / win + 1e-12)
    return (starts[1:] + win) / SR, np.maximum(0, np.diff(L))


def beat_phase(hi, lo, period):
    """first beat time in [0, period) at 1 ms resolution, plus a 0-1 confidence of beat-vs-offbeat"""
    nb = int(round(period * 1000))
    t, d = attack_envelope(hi, 256)
    h = circ_smooth(fold(t, d, period, nb), 15)
    i = int(np.argmax(h))
    # the other eighth-note candidate: strongest attack within +-1/8 beat of the off-beat
    cand = np.arange(i + nb // 2 - nb // 8, i + nb // 2 + nb // 8) % nb
    j = int(cand[np.argmax(h[cand])])
    # 30-150 Hz energy in the quarter beat after each candidate (kick body)
    c = np.concatenate([[0.0], np.cumsum(lo ** 2)])
    tt = np.arange(0, lo.size / SR - 0.01, 0.001)
    idx = (tt * SR).astype(int)
    e = fold(tt, c[idx + int(0.004 * SR)] - c[idx], period, nb)

    def quarter_db(a):
        return 10 * np.log10(np.take(e, np.arange(a, a + nb // 4) % nb).sum() + 1e-12)

    s = np.log2(h[i] / max(h[j], 1e-12)) + (quarter_db(i) - quarter_db(j)) / 3
    on = i if s >= 0 else j
    contrast = h[on] / (np.median(h) + 1e-12)
    return (on + 0.5) * period / nb, min(1.0, abs(s) / 1.5), contrast


def choose_downbeat(bands, lowspec, lowfreqs, first, period, dur):
    """which of the 4 beats is beat 1 -> (class 0..3, scores)"""
    nbeats = int((dur - first) / period)
    # (a) structural changes: 1-bar novelty on a half-beat grid; a change counts for the beat it falls in
    B = bands.reshape(bands.shape[0], 16, 4).sum(2)
    C = np.vstack([np.zeros((1, 16)), np.cumsum(B, axis=0, dtype=np.float64)])
    hp = period / 2
    hs = first + hp * np.arange(2 * nbeats)
    a = np.clip(np.round(hs * FPS).astype(int), 0, B.shape[0])
    b = np.clip(np.round((hs + hp) * FPS).astype(int), 0, B.shape[0])
    F = 10 * np.log10((C[b] - C[a]) / np.maximum(1, b - a)[:, None] + 1e-10)
    F = np.maximum(F, F.max() - 70)
    W = 8
    cs = np.vstack([np.zeros((1, 16)), np.cumsum(F, axis=0)])
    nov = np.zeros(len(F))
    hh = np.arange(W, len(F) - W)
    nov[hh] = np.linalg.norm((cs[hh + W] - cs[hh]) / W - (cs[hh] - cs[hh - W]) / W, axis=1)
    struct = np.zeros(4)
    for h in hh:
        if nov[h] >= nov[max(0, h - 4):h + 5].max() and nov[h] > 0:
            struct[(h // 2) % 4] += nov[h] ** 2
    struct /= struct.sum() + 1e-12
    # (b) bass-line / harmony changes: spectral distance between consecutive beats
    fb = np.floor((np.arange(lowspec.shape[0]) / FPS - first) / period).astype(int)
    ok = (fb >= 0) & (fb < nbeats)
    V = np.zeros((nbeats, lowspec.shape[1]))
    np.add.at(V, fb[ok], lowspec[ok])
    V = np.log1p(100 * V / (np.bincount(fb[ok], minlength=nbeats)[:, None] + 1e-9) / (V.max() + 1e-12))
    harm = np.zeros(4)
    for lo_f, hi_f, wgt in ((30, 150, 1.0), (150, 500, 0.5)):
        U = V[:, (lowfreqs >= lo_f) & (lowfreqs < hi_f)]
        U = U - U.mean(1, keepdims=True)
        U /= np.linalg.norm(U, axis=1, keepdims=True) + 1e-9
        d = np.concatenate([[0], 1 - np.sum(U[1:] * U[:-1], 1)])
        cls = np.array([d[m::4][1:].mean() for m in range(4)])
        harm += wgt * cls / (cls.sum() + 1e-12)
    score = struct + harm
    return int(np.argmax(score)), score


# ---------------------------------------------------------------------------------------------- sections

def bar_features(named, env, t0, bar, dur):
    """per bar (bar -1 is the pickup before t0 when there is one): low/mid/high dB relative to the song's loud level,
    total dB, onset density"""
    first = -1 if t0 > 0.25 * bar else 0
    nbar = int(np.floor((dur - t0) / bar + 0.25))  # a last bar that is >= 3/4 complete counts
    idx = np.arange(first, nbar)
    ft = np.arange(named.shape[0]) / FPS
    bi = np.floor((ft - t0) / bar).astype(int)
    feats = np.zeros((idx.size, 5))
    for k, i in enumerate(idx):
        s = bi == i
        p = named[s].mean(0) + 1e-10
        feats[k, :3] = 10 * np.log10(p)
        feats[k, 3] = 10 * np.log10(p.sum())
        feats[k, 4] = env[s].mean()
    full = idx >= 0
    ref = np.percentile(feats[full, :4], 90, axis=0)
    feats[:, :4] -= ref
    feats[:, 4] = 10 * np.log10(feats[:, 4] / (np.percentile(feats[full, 4], 90) + 1e-12) + 1e-3)
    return idx, feats


NOV_W = np.array([1.0, 0.7, 0.7, 0.0, 3.0])  # weights of low, mid, high, total, onset in the novelty (dB units)
NOV_T = 4.0  # a change smaller than this is not a section boundary


def bar_novelty(F, w=4):
    """novelty at each bar line: difference of the medians of the w bars after and before it (a 1-bar fill can't
    move a median of 4)"""
    n = len(F)
    nov = np.zeros(n)
    for k in range(1, n):
        a, b = F[max(0, k - w):k], F[k:k + w]
        if len(a) >= 2 and len(b) >= 2:
            nov[k] = np.linalg.norm((np.median(b, 0) - np.median(a, 0)) * NOV_W)
    return nov


def step_novelty(F, k):
    """sharper 2-bar step at bar position k (to place a boundary that is not on the phrase grid)"""
    a, b = F[max(0, k - 2):k], F[k:k + 2]
    if len(a) == 0 or len(b) == 0:
        return 0.0
    return float(np.linalg.norm((b.mean(0) - a.mean(0)) * NOV_W))


def boundaries(idx, F):
    """section boundaries (bar numbers), the bar novelty and the phrase offset (bar index mod 8 of phrase starts)"""
    n = len(F)
    nov = bar_novelty(F)
    peaks = []
    for k in range(1, n):
        if nov[k] >= NOV_T and nov[k] >= nov[max(1, k - 2):k + 3].max() and not (peaks and k - peaks[-1] <= 2):
            peaks.append(k)
    # the median novelty is flat over +-1 bar; place each peak on the sharpest 2-bar step near it
    peaks = sorted({max(range(max(1, k - 2), min(n, k + 3)),
                        key=lambda q: step_novelty(F, q) * (1 - 0.1 * abs(q - k))) for k in peaks})
    # phrases: the big changes fall on a common 8-bar grid
    pv = np.zeros(8)
    for k in peaks:
        pv[idx[k] % 8] += min(nov[k], 12.0) ** 2
    o4 = int(np.argmax(pv[:4] + pv[4:]))
    off = o4 if pv[o4] >= pv[o4 + 4] else o4 + 4

    def on_grid(k, step):
        return (idx[k] - off) % step == 0

    cuts = {}
    for k in peaks:
        # snap to the strongest 4-bar line within 2 bars when it is nearly as strong; else place it on the sharpest step
        grid = [q for q in range(max(1, k - 2), min(n, k + 3)) if on_grid(q, 4)]
        best = None
        if grid:
            q = max(grid, key=lambda q: nov[q] * (1.15 if on_grid(q, 8) else 1.0))
            if nov[q] >= 0.7 * nov[k]:
                best = q
        if best is None:
            best = max(range(max(1, k - 1), min(n, k + 2)), key=lambda q: step_novelty(F, q))
        cuts[best] = max(cuts.get(best, 0.0), nov[k])
    out = []
    for k in sorted(cuts):
        if k < 2:  # a fade-in / pickup bar is part of the intro
            continue
        if out and k - out[-1] <= 2:  # two cuts 1-2 bars apart: keep the stronger
            if cuts[k] > cuts[out[-1]]:
                out[-1] = k
            continue
        out.append(k)
    return [int(idx[k]) for k in out], nov, off, pv


def classify(seg_feats, length):
    low, mid, high, tot, ons = np.median(seg_feats, axis=0)
    if low >= -3.5 and tot >= -3.5:
        return "drop"
    if low <= -4 and length >= 8:
        return "breakdown"
    return "section"


def sections(idx, F, cuts):
    pos = {int(b): k for k, b in enumerate(idx)}

    def fb(b):  # features of bar b
        return F[pos[b]]

    def feats(s, e):
        return F[pos[s]:pos[e - 1] + 1]

    starts = [int(idx[0])] + cuts
    ends = cuts + [int(idx[-1]) + 1]
    segs = [{"start": s, "end": e, "kind": classify(feats(s, e), e - s)} for s, e in zip(starts, ends)]

    # a short intro straight into full energy (with more drops later) is the intro groove, not the first drop
    if len(segs) > 2 and segs[0]["end"] - segs[0]["start"] < 8 and segs[1]["kind"] == "drop" and \
            any(s["kind"] == "drop" for s in segs[2:]):
        segs[1]["start"] = segs[0]["start"]
        segs.pop(0)
    segs[0]["kind"] = "intro"
    # a "breakdown" before the first drop is just a quieter part of the intro / tease
    first_drop = next((s["start"] for s in segs if s["kind"] == "drop"), None)
    for s in segs:
        if s["kind"] == "breakdown" and (first_drop is None or s["start"] < first_drop):
            s["kind"] = "section"

    def merge_same(segs):
        out = []
        for sg in segs:
            if out and out[-1]["kind"] == sg["kind"] and sg["kind"] in ("drop", "breakdown"):
                out[-1]["end"] = sg["end"]
            else:
                out.append(dict(sg))
        return out

    segs = merge_same(segs)

    # gaps and builds right before each drop
    out = []
    for sg in segs:
        prev = out[-1] if out else None
        if sg["kind"] == "drop" and prev is not None and prev["kind"] != "drop" and sg["start"] - prev["start"] >= 4:
            D, P0 = sg["start"], prev["start"]
            # gap: the last 1-2 bars before the drop are bass-out or near-silent compared with the bars before them
            g = 0
            ctx = np.array([fb(q) for q in range(max(P0, D - 10), D - 2)]) if D - 2 > P0 else None
            if ctx is not None:
                c_low, c_tot = np.median(ctx[:, 0]), np.median(ctx[:, 3])
                for L, need in ((1, 8), (2, 5)):
                    f = fb(D - L)
                    if (f[0] <= c_low - need and f[0] <= -10) or f[3] <= c_tot - 8:
                        g = L
                    else:
                        break
            # build: the 8 (or 4) bars before the drop with the bass gone, or thinning while highs/onsets rise
            blen = 0
            for want, L in (("gone", 8), ("gone", 4), ("rising", 8), ("rising", 4)):
                s0 = D - L
                # the build takes the whole segment, or leaves at least 4 bars of it (never the whole intro)
                if s0 < P0 or (s0 == P0 and prev["kind"] == "intro") or 0 < s0 - P0 < 4 or D - g - s0 < 2:
                    continue
                part = feats(s0, D - g)
                rest = feats(P0, s0) if s0 > P0 else None
                half = len(part) // 2
                low = np.median(part[:, 0])
                if want == "gone":
                    ok = low <= -10 and (rest is None or np.median(rest[:, 0]) - low >= 3)
                else:
                    ok = low <= -4 and (part[half:, 2].mean() - part[:half, 2].mean() >= 2.5 or
                                        part[half:, 4].mean() - part[:half, 4].mean() >= 1.5)
                if ok:
                    blen = L
                    break
            if blen:
                if D - blen > P0:
                    prev["end"] = D - blen
                    out.append({"start": D - blen, "end": D - g, "kind": "build"})
                else:
                    prev["kind"], prev["end"] = "build", D - g
            else:
                prev["end"] = D - g
            if g:
                out.append({"start": D - g, "end": D, "kind": "gap"})
        out.append(dict(sg))
    segs = [s for s in out if s["end"] > s["start"]]

    # everything after the last drop is the outro
    last_drop = max((k for k, s in enumerate(segs) if s["kind"] == "drop"), default=None)
    if last_drop is not None and last_drop > 0 and last_drop < len(segs) - 1:
        segs = segs[:last_drop + 1] + [{"start": segs[last_drop + 1]["start"], "end": segs[-1]["end"], "kind": "outro"}]
    # leftovers shorter than 4 bars (other than gaps / builds) join the segment before them
    merged = []
    for sg in segs:
        if merged and sg["end"] - sg["start"] < 4 and sg["kind"] in ("section", "breakdown") and \
                merged[-1]["kind"] not in ("gap",):
            merged[-1]["end"] = sg["end"]
        else:
            merged.append(sg)
    segs = merge_same(merged)
    if len(segs) > 2 and segs[-1]["end"] - segs[-1]["start"] < 2:  # a 1-bar tail is not an outro
        segs[-2]["end"] = segs[-1]["end"]
        segs.pop()
    segs[0]["kind"] = "intro"
    if len(segs) > 1 and segs[-1]["kind"] not in ("drop", "build", "gap"):
        segs[-1]["kind"] = "outro"
    return segs


def label(segs):
    names = {"intro": "Intro", "outro": "Outro", "drop": "Drop", "breakdown": "Breakdown", "build": "Build",
             "gap": "Gap", "section": "Section"}
    count = {k: 0 for k in names}
    for s in segs:
        k = s["kind"]
        count[k] += 1
        if k in ("intro", "outro"):
            s["label"] = names[k]
        elif k == "drop":
            s["label"] = f"Drop {count[k]}"
        elif k == "section":
            s["label"] = "Section " + "ABCDEFGHIJKLMNOPQRSTUVWXYZ"[(count[k] - 1) % 26]
        else:  # Breakdown, Breakdown 2, Build, Build 2, Gap, Gap 2
            s["label"] = names[k] if count[k] == 1 else f"{names[k]} {count[k]}"
    return segs


# ---------------------------------------------------------------------------------------------- main

def analyse(path, name, debug=False):
    x = decode(path)
    dur = x.size / SR
    bands, named, lowspec, lowfreqs = stft_features(x)
    env = onset_envelope(bands)
    bpm0 = tempo_autocorr(env)
    bpm, comb = refine_tempo(env, bpm0)
    period = 60 / bpm
    hi, lo = band_signals(x)
    first, onbeat_conf, contrast = beat_phase(hi, lo, period)
    del hi, lo
    m, dscore = choose_downbeat(bands, lowspec, lowfreqs, first, period, dur)
    t0 = first + m * period
    idx, F = bar_features(named, env, t0, 4 * period, dur)
    cuts, nov, off, pv = boundaries(idx, F)
    segs = label(sections(idx, F, cuts))
    srt = sorted(dscore)[::-1]
    conf_tempo = float(np.clip((contrast - 1.2) / 2.0, 0, 1) * 0.5 + np.clip((comb - 1.5) / 3, 0, 1) * 0.5)
    conf_down = float(np.clip((srt[0] - srt[1]) / max(srt[0], 1e-9) * 2.5, 0, 1) * (0.5 + 0.5 * onbeat_conf))
    res = {
        "version": 1,
        "name": name or os.path.splitext(os.path.basename(path))[0],
        "duration": round(dur, 3),
        "bpm": round(float(bpm), 2),
        "t0": round(float(t0), 3),
        "sections": [{"bar": int(s["start"]), "label": s["label"], "kind": s["kind"]} for s in segs],
        "confidence": {"tempo": round(conf_tempo, 2), "downbeat": round(conf_down, 2)},
    }
    if debug:
        print(f"bpm autocorr {bpm0:.3f} refined {bpm:.4f} comb {comb:.2f} first beat {first:.4f} "
              f"on-beat conf {onbeat_conf:.2f} hf contrast {contrast:.2f}")
        print("downbeat scores", np.round(dscore, 3), "class", m, "phrase votes", np.round(pv / max(pv.sum(), 1e-9), 2),
              "offset", off, "cuts", cuts)
        for k, b in enumerate(idx):
            f = F[k]
            print(f"  bar {b:4d} low {f[0]:6.1f} mid {f[1]:6.1f} high {f[2]:6.1f} tot {f[3]:6.1f} ons {f[4]:5.1f}"
                  f"  nov {nov[k]:5.1f}{'  <' if (b - off) % 4 == 0 else ''}{'  CUT' if b in cuts else ''}")
    return res, segs


def main():
    ap = argparse.ArgumentParser(description="Tempo, bar grid and sections of a dance track, as JSON for the studio.")
    ap.add_argument("audio", help="wav/mp3/m4a/flac/aiff")
    ap.add_argument("out", help="output .json")
    ap.add_argument("--name", help="display name (default: the file name)")
    ap.add_argument("--debug", action="store_true", help=argparse.SUPPRESS)
    a = ap.parse_args()
    try:  # names with characters the console can't show must not crash the summary
        sys.stdout.reconfigure(errors="replace")
    except (AttributeError, ValueError):
        pass
    t = time.time()
    out_dir = os.path.dirname(os.path.abspath(a.out))
    if not os.path.isdir(out_dir):
        raise Fail(f"output folder does not exist: {out_dir}")
    res, segs = analyse(a.audio, a.name, a.debug)
    try:
        with open(a.out, "w", encoding="utf-8") as f:
            json.dump(res, f, indent=1, ensure_ascii=False)
            f.write("\n")
    except OSError as e:
        raise Fail(f"could not write {a.out}: {e}")
    bar = 240 / res["bpm"]
    print(f"{res['name']}: {res['duration']:.1f} s, {res['bpm']:.2f} BPM, bar 0 at {res['t0']:.3f} s "
          f"(confidence tempo {res['confidence']['tempo']:.2f}, downbeat {res['confidence']['downbeat']:.2f})")
    for s in segs:
        at = max(0.0, res["t0"] + s["start"] * bar)
        print(f"  bar {s['start']:4d}-{s['end']:<4d} {s['label']:<12s} at {at:6.2f} s  ({s['kind']})")
    print(f"wrote {a.out} in {time.time() - t:.1f} s")


if __name__ == "__main__":
    try:
        main()
    except Fail as e:
        print("song_analyse: error: " + str(e), file=sys.stderr)
        sys.exit(1)
    except KeyboardInterrupt:
        sys.exit(130)
