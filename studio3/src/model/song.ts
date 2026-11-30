/* Song grid. Times in the project are in BARS (bar 0 = the song's first downbeat); the engine works in seconds.

   The grid comes from the loaded song's map (tempo, first downbeat, sections; see SongMap). These are live
   bindings: the boot calls setSong() before the editor first renders, and they don't change after that
   (switching songs reloads the studio). */
import type { SnapMode } from './types.ts';

/** what a stretch of the song does; the film reacts to these (drops hit, gaps slow time, builds wind up) */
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
/** a song as tools/song_analyse.py (and the Song panel) describe it */
export interface SongMap {
  id: string;
  name: string;
  /** seconds */
  duration: number;
  bpm: number;
  /** seconds of the first downbeat (bar 0) */
  t0: number;
  /** section starts in bars; the first one starts with the song */
  sections: { bar: number; label: string; kind: SectionKind }[];
  /** the preview file (served by the studio server) */
  audio: string;
}
/** the film's own song, as it was before songs could be loaded */
export const WYHI_SONG: SongMap = {
  id: 'wyhi',
  name: 'Where Your Heart Is',
  duration: 178.4,
  bpm: 133.92,
  t0: 0.36,
  audio: '/assets/track.m4a',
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

export let SONG: SongMap = WYHI_SONG,
  BPM = SONG.bpm,
  BEAT = 60 / BPM,
  BAR = 4 * BEAT,
  T0 = SONG.t0;
/** bars → seconds */
export const barT = (b: number) => T0 + b * BAR;
/** seconds → bars */
export const tBar = (t: number) => (t - T0) / BAR;
/** the song's start and end in bars, and its length in seconds */
export let BAR_START = tBar(0),
  DUR = SONG.duration,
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
export type Section = [start: number, end: number, label: string, kind: SectionKind];
/** the song's sections (bars): the default clip layout, the phrase markers on the ruler, and what the film does
    when (drops hit, gaps slow time, builds wind up). The first starts with the song, the last ends with it. */
export const SECTIONS: Section[] = [];
function buildSections() {
  const list = [...SONG.sections].sort((a, b) => a.bar - b.bar);
  SECTIONS.length = 0;
  list.forEach((s, k) =>
    SECTIONS.push([k === 0 ? BAR_START : s.bar, k === list.length - 1 ? BAR_END : list[k + 1].bar, s.label, s.kind]),
  );
}
buildSections();
/** loads a song's map into the grid (before the editor renders); `seconds` is the audio file's real length */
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
/** the downbeats where the bass slams back in: the start of each drop that doesn't follow another drop */
export const dropStarts = (): number[] =>
  SECTIONS.filter((s, k) => s[3] === 'drop' && SECTIONS[k - 1]?.[3] !== 'drop').map(s => s[0]);
/** the song fade-out (scene fadeStart = bar number as the ruler shows it, 1-based; fadeLen in bars):
    [start, length] in song seconds, or null when there is none */
export function fadeOutSpan(rulerBar: number, lenBars: number): [number, number] | null {
  return lenBars > 0 && Number.isFinite(rulerBar) ? [barT(rulerBar - 1), lenBars * BAR] : null;
}
/** the fade-out's gain at time t: 1 before it, 0 after it. A straight ramp, the same as the studio server's render
    filter (volume='1-(t-S)/L'), so the preview, the picture and the rendered audio fade alike. */
export function fadeOutGain(rulerBar: number, lenBars: number, t: number): number {
  const span = fadeOutSpan(rulerBar, lenBars);
  return span ? 1 - clamp((t - span[0]) / span[1], 0, 1) : 1;
}
export const sectionAt = (bar: number): Section => SECTIONS.find(s => bar < s[1]) || SECTIONS[SECTIONS.length - 1];
/** the slowed-down world clock: 8% through a gap, slowing to 35% across a build into a drop */
export function worldTime(t: number) {
  let w = 0;
  for (const [a, b, , kind] of SECTIONS) {
    const t0 = Math.max(0, barT(a)),
      t1 = barT(b);
    if (t <= t0) break;
    const x = Math.min(t, t1) - t0,
      L = t1 - t0;
    if (kind === 'gap') w += 0.08 * x;
    else if (kind === 'build' && L > 0) w += x - (0.65 * x * x) / (2 * L);
    else w += x;
  }
  return w + Math.max(0, t - barT(BAR_END));
}
export const snapBar = (b: number, mode: SnapMode | null | undefined) =>
  mode === 'bar' ? Math.round(b) : mode === 'beat' ? Math.round(b * 4) / 4 : b;
