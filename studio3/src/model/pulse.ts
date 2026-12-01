import { BEAT, BAR, SECTIONS, SONG, barT, clamp, dropStarts, type SongMap } from './song.ts';

let cache: { song: SongMap; downbeats: [t: number, weight: number][]; driving: [t0: number, t1: number][] } | null =
  null;
function songMarks() {
  if (cache?.song !== SONG) {
    const drops = new Set(dropStarts(SECTIONS));
    cache = {
      song: SONG,
      downbeats: SECTIONS.filter(([start]) => start > 0.5).map(([start]) => [barT(start), drops.has(start) ? 1 : 0.35]),
      driving: SECTIONS.filter(s => s[3] === 'drop').map(([a, b]) => [barT(a), barT(b)]),
    };
  }
  return cache;
}

interface Pulse {
  beat: number;
  swell: number;
  hit: number;
  sinceDrop: number;
}

export function pulseAt(t: number): Pulse {
  let swell = 0;
  let hit = 0;
  let sinceDrop = Infinity;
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
    const beats = (t - barT(0)) / BEAT;
    const phase = Math.max(0, beats - Math.floor(beats + 1e-6)) * BEAT;
    beat = Math.exp(-phase / 0.12);
  }
  return { beat: clamp(beat, 0, 1), swell, hit, sinceDrop };
}
