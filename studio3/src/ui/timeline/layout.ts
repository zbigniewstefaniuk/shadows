/* timeline geometry: lane heights, the bar ↔ px axis and the small types every lane shares */
import { BAR_START, BAR_END } from '../../model/song.ts';
import type { MenuEntry } from '../controls/ContextMenu.tsx';

/** a number → number mapping: toX (bar → px), toBar (px → bar), snap (bar → snapped bar), value → y */
export type NumFn = (v: number) => number;
/** where the pointer is (DOM and React pointer / mouse events) */
export interface ClientPoint {
  clientX: number;
  clientY: number;
}
/** opens the keyframe menu for `ids` at (x, y); `target` is the key that was right-clicked */
export type OpenKeyMenu = (x: number, y: number, ids: string[], target: string) => void;
/** opens a context menu with these items at (x, y) */
export type OpenMenu = (x: number, y: number, items: MenuEntry[]) => void;
/** a rubber-band selection in lane coordinates */
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** room left of the first bar and right of the last one */
export const PAD = 12;
/** the track-header column (lane names), pinned at the left while the lanes scroll under it */
export const HEAD = 188; // = --head in styles.css
/** where bar 1 starts: after the header column and the pad */
export const LEFT = HEAD + PAD;
/** lane heights in px (ovRow: one row of the overview lane, em: one emitter lane) */
export const LANE = { ruler: 28, clips: 92, audio: 52, ovRow: 28, graph: 132, air: 108, em: 26, folded: 30 };
/** the furthest you can zoom in */
export const MAX_PX_PER_BAR = 220;
/* one shared empty list (stable for effects): no selected key ids, no keys */
export const NO_KEYS: never[] = [];

/** the time axis at this zoom: bar ↔ px, and the width of the whole song */
export function timeAxis(pxPerBar: number) {
  const toX = (bar: number) => LEFT + (bar - BAR_START) * pxPerBar,
    toBar = (x: number) => (x - LEFT) / pxPerBar + BAR_START;
  return { toX, toBar, width: toX(BAR_END) + PAD };
}
