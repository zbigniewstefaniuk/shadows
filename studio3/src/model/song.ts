import { ASSETS, FILM_SONG_BPM, FILM_SONG_FIRST_DOWNBEAT } from '../constants.ts';
import type { SnapMode } from './types.ts';

export type SectionKind = 'intro' | 'section' | 'build' | 'gap' | 'drop' | 'breakdown' | 'outro';
export const SECTION_KINDS: Record<SectionKind, string> = {
  intro: 'Intro',
  section: 'Section',
  build: 'Build',
  gap: 'Gap',
  drop: 'Drop',
  breakdown: 'Breakdown',
  outro: 'Outro',
};
export interface SongMap {
  id: string;
  name: string;
  duration: number;
  bpm: number;
  t0: number;
  sections: { bar: number; label: string; kind: SectionKind }[];
  audio: string;
}
export const WYHI_SONG: SongMap = {
  id: 'wyhi',
  name: 'Where Your Heart Is',
  duration: 178.4,
  bpm: FILM_SONG_BPM,
  t0: FILM_SONG_FIRST_DOWNBEAT,
  audio: ASSETS.filmSongPreview,
  sections: [
    { bar: -1, label: 'Intro', kind: 'intro' },
    { bar: 6, label: 'Tease A', kind: 'section' },
    { bar: 14, label: 'Tease B', kind: 'section' },
    { bar: 20, label: 'Gap', kind: 'gap' },
    { bar: 22, label: 'Drop 1 · A', kind: 'drop' },
    { bar: 30, label: 'Drop 1 · B', kind: 'drop' },
    { bar: 38, label: 'Drop 1 · C', kind: 'drop' },
    { bar: 46, label: 'Drop 1 · D', kind: 'drop' },
    { bar: 54, label: 'Breakdown A', kind: 'breakdown' },
    { bar: 62, label: 'Breakdown B', kind: 'breakdown' },
    { bar: 70, label: 'Breakdown C', kind: 'breakdown' },
    { bar: 78, label: 'Breakdown D', kind: 'breakdown' },
    { bar: 86, label: 'Build', kind: 'build' },
    { bar: 94, label: 'Drop 2', kind: 'drop' },
  ],
};

export let SONG: SongMap = WYHI_SONG;
let BPM = SONG.bpm;
export let BEAT = 60 / BPM;
export let BAR = 4 * BEAT;
export let T0 = SONG.t0;
export const barT = (b: number) => T0 + b * BAR;
export const tBar = (t: number) => (t - T0) / BAR;
export let BAR_START = tBar(0);
export let DUR = SONG.duration;
export let BAR_END = tBar(DUR);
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
export const fmt = (t: number) => {
  t = Math.max(0, t);
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
};
export const fmtBar = (b: number) => {
  b = Math.max(0, b);
  const bb = Math.floor(b + 1e-6);
  const beat = Math.floor((b - bb) * 4 + 1e-6);
  return `${bb + 1}.${beat + 1}`;
};
type Section = [start: number, end: number, label: string, kind: SectionKind];
export const SECTIONS: Section[] = [];
function buildSections() {
  const list = [...SONG.sections].sort((a, b) => a.bar - b.bar);
  SECTIONS.length = 0;
  list.forEach((s, k) =>
    SECTIONS.push([k === 0 ? BAR_START : s.bar, k === list.length - 1 ? BAR_END : list[k + 1].bar, s.label, s.kind]),
  );
}
buildSections();
export function setSong(map: SongMap, seconds?: number) {
  SONG = map;
  BPM = map.bpm;
  BEAT = 60 / BPM;
  BAR = 4 * BEAT;
  T0 = map.t0;
  BAR_START = tBar(0);
  DUR = seconds && seconds > 1 ? seconds : map.duration;
  BAR_END = tBar(DUR);
  buildSections();
}
export const dropStarts = (): number[] =>
  SECTIONS.filter((s, k) => s[3] === 'drop' && SECTIONS[k - 1]?.[3] !== 'drop').map(s => s[0]);
export function fadeOutSpan(rulerBar: number, lenBars: number): [number, number] | null {
  return lenBars > 0 && Number.isFinite(rulerBar) ? [barT(rulerBar - 1), lenBars * BAR] : null;
}
export function fadeOutGain(rulerBar: number, lenBars: number, t: number): number {
  const span = fadeOutSpan(rulerBar, lenBars);
  return span ? 1 - clamp((t - span[0]) / span[1], 0, 1) : 1;
}
export const sectionAt = (bar: number): Section => SECTIONS.find(s => bar < s[1]) || SECTIONS[SECTIONS.length - 1];
export function worldTime(t: number) {
  let w = 0;
  for (const [a, b, , kind] of SECTIONS) {
    const t0 = Math.max(0, barT(a));
    const t1 = barT(b);
    if (t <= t0) break;
    const x = Math.min(t, t1) - t0;
    const spanLength = t1 - t0;
    if (kind === 'gap') w += 0.08 * x;
    else if (kind === 'build' && spanLength > 0) w += x - (0.65 * x * x) / (2 * spanLength);
    else w += x;
  }
  return w + Math.max(0, t - barT(BAR_END));
}
export const snapBar = (b: number, mode: SnapMode | null | undefined) =>
  mode === 'bar' ? Math.round(b) : mode === 'beat' ? Math.round(b * 4) / 4 : b;
