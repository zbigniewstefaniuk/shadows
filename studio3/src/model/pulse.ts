/* Beat pulse: how the particles breathe with the song's structure. Pure functions of time on the song grid, so
   the preview and the render stay frame-exact and seekable.

   Big moves only at structure points: a swell through the last bar of every section, a release on its downbeat
   (much harder where a drop slams in), and a gentle breath on each beat inside the drops. Nothing pumps elsewhere. */
import { BEAT, BAR, SECTIONS, SONG, barT, clamp, dropStarts, type SongMap } from './song.ts';

/** the loaded song's downbeats and drop stretches, worked out once per song */
let cache: { song: SongMap; downbeats: [t: number, weight: number][]; driving: [t0: number, t1: number][] } | null =
  null;
function songMarks() {
  if (cache?.song !== SONG) {
    const drops = new Set(dropStarts());
    cache = {
      song: SONG,
      // section starts after the first bar: [time of the downbeat, how hard it lands 0..1]
      downbeats: SECTIONS.filter(([start]) => start > 0.5).map(([start]) => [barT(start), drops.has(start) ? 1 : 0.35]),
      // where the kick drives every beat
      driving: SECTIONS.filter(s => s[3] === 'drop').map(([a, b]) => [barT(a), barT(b)]),
    };
  }
  return cache;
}

export interface Pulse {
  /** 0..1: a breath on each beat inside the drops, falling off in ~0.12 s */
  beat: number;
  /** 0..1: rises through the last bar before a section downbeat (anticipation) */
  swell: number;
  /** 0..1: the release on a section downbeat, ~0.4 s, weighted (drops land at 1) */
  hit: number;
  /** seconds since the last drop downbeat (Infinity before the first) */
  sinceDrop: number;
}

export function pulseAt(t: number): Pulse {
  let swell = 0,
    hit = 0,
    sinceDrop = Infinity;
  const { downbeats, driving } = songMarks();
  for (const [tb, weight] of downbeats) {
    const dt = t - tb;
    if (dt < 0 && dt > -BAR) swell = Math.max(swell, weight * Math.pow(1 + dt / BAR, 2));
    if (dt >= 0) {
      hit = Math.max(hit, weight * Math.exp(-dt / 0.4));
      if (weight === 1) sinceDrop = dt;
    }
  }
  let beat = 0;
  if (driving.some(([a, b]) => t >= a && t < b)) {
    // seconds since the last beat; the epsilon keeps a beat landing exactly on the grid from reading as a full beat late
    const beats = (t - barT(0)) / BEAT,
      phase = Math.max(0, beats - Math.floor(beats + 1e-6)) * BEAT;
    beat = Math.exp(-phase / 0.12);
  }
  return { beat: clamp(beat, 0, 1), swell, hit, sinceDrop };
}
