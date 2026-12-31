import { NEUTRAL_SONG, NO_SONG_ID } from '../constants.ts';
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
  beatsPerBar: number;
  t0: number;
  sections: { bar: number; label: string; kind: SectionKind }[];
  audio: string;
}
export const NO_SONG: SongMap = {
  id: NO_SONG_ID,
  name: 'No song',
  duration: NEUTRAL_SONG.seconds,
  bpm: NEUTRAL_SONG.bpm,
  beatsPerBar: NEUTRAL_SONG.beatsPerBar,
  t0: NEUTRAL_SONG.firstDownbeat,
  audio: '',
  sections: [{ bar: 0, label: 'Song', kind: 'section' }],
};

export let SONG: SongMap = NO_SONG;
let BPM = SONG.bpm;
export let BEAT = 60 / BPM;
export let BEATS_PER_BAR = SONG.beatsPerBar;
export let BAR = BEATS_PER_BAR * BEAT;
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
export const shortTime = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
export const fmt = (t: number) => {
  t = Math.max(0, t);
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
};
export const fmtBar = (b: number) => {
  b = Math.max(0, b);
  const bb = Math.floor(b + 1e-6);
  const beat = Math.floor((b - bb) * BEATS_PER_BAR + 1e-6);
  return `${bb + 1}.${beat + 1}`;
};
export type Section = [start: number, end: number, label: string, kind: SectionKind];
export const songSeconds = (map: SongMap, seconds?: number) => (seconds && seconds > 1 ? seconds : map.duration);
export function songSections(map: SongMap, seconds: number): Section[] {
  const bar = map.beatsPerBar * (60 / map.bpm);
  const list = [...map.sections].sort((a, b) => a.bar - b.bar);
  return list.map((s, k): Section => [
    k === 0 ? (0 - map.t0) / bar : s.bar,
    k === list.length - 1 ? (seconds - map.t0) / bar : list[k + 1].bar,
    s.label,
    s.kind,
  ]);
}
export const SECTIONS: Section[] = [];
function buildSections() {
  SECTIONS.splice(0, SECTIONS.length, ...songSections(SONG, DUR));
}
buildSections();
export function setSong(map: SongMap, seconds?: number) {
  SONG = map;
  BPM = map.bpm;
  BEAT = 60 / BPM;
  BEATS_PER_BAR = map.beatsPerBar;
  BAR = BEATS_PER_BAR * BEAT;
  T0 = map.t0;
  BAR_START = tBar(0);
  DUR = songSeconds(map, seconds);
  BAR_END = tBar(DUR);
  buildSections();
}
export const dropStarts = (sections: readonly Section[]): number[] =>
  sections.filter((s, k) => s[3] === 'drop' && sections[k - 1]?.[3] !== 'drop').map(s => s[0]);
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
  mode === 'bar' ? Math.round(b) : mode === 'beat' ? Math.round(b * BEATS_PER_BAR) / BEATS_PER_BAR : b;
