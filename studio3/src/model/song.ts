/* Song grid. Times in the project are in BARS (bar 0 = first downbeat at 0.36 s); the engine works in seconds. */
import type { SnapMode } from './types.ts';

export const BPM = 133.92,
  BEAT = 60 / BPM,
  BAR = 4 * BEAT,
  T0 = 0.36,
  DUR = 178.4;
/** bars → seconds */
export const barT = (b: number) => T0 + b * BAR;
/** seconds → bars */
export const tBar = (t: number) => (t - T0) / BAR;
export const BAR_START = tBar(0),
  BAR_END = tBar(DUR);
export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (x: number) => {
  x = clamp(x, 0, 1);
  return x * x * (3 - 2 * x);
};
export const easeIO = (x: number) => {
  x = clamp(x, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
export const easeOut = (x: number) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
/** m:ss.ss */
export const fmt = (t: number) => {
  t = Math.max(0, t);
  const m = Math.floor(t / 60),
    s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
};
/** bar.beat, 1-based */
export const fmtBar = (b: number) => {
  b = Math.max(0, b);
  const bb = Math.floor(b + 1e-6),
    beat = Math.floor((b - bb) * 4 + 1e-6);
  return `${bb + 1}.${beat + 1}`;
};
export type Section = [start: number, end: number, label: string];
/* the song's sections (bars) — the default clip layout and the phrase markers on the ruler */
export const SECTIONS: Section[] = [
  [BAR_START, 6, 'Intro'],
  [6, 14, 'Tease A'],
  [14, 20, 'Tease B'],
  [20, 22, 'Gap'],
  [22, 30, 'Drop 1 · A'],
  [30, 38, 'Drop 1 · B'],
  [38, 46, 'Drop 1 · C'],
  [46, 54, 'Drop 1 · D'],
  [54, 62, 'Breakdown A'],
  [62, 70, 'Breakdown B'],
  [70, 78, 'Breakdown C'],
  [78, 86, 'Breakdown D'],
  [86, 94, 'Build'],
  [94, BAR_END, 'Drop 2'],
];
export const sectionAt = (bar: number): Section => SECTIONS.find(s => bar < s[1]) || SECTIONS[SECTIONS.length - 1];
/** the slowed-down world clock: 8% in the gap, ramping down through the build */
export function worldTime(t: number) {
  const g0 = barT(20),
    g1 = barT(22),
    b0 = barT(86),
    b1 = barT(94),
    L = b1 - b0;
  let w = Math.min(t, g0);
  if (t > g0) w += 0.08 * (Math.min(t, g1) - g0);
  if (t > g1) w += Math.min(t, b0) - g1;
  if (t > b0) {
    const x = Math.min(t, b1) - b0;
    w += x - (0.65 * x * x) / (2 * L);
  }
  if (t > b1) w += t - b1;
  return w;
}
export const snapBar = (b: number, mode: SnapMode | null | undefined) =>
  mode === 'bar' ? Math.round(b) : mode === 'beat' ? Math.round(b * 4) / 4 : b;
