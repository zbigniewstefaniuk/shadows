import { TIMELINE_LEFT, TIMELINE_PADDING } from '../../constants.ts';
import { BAR_START, BAR_END } from '../../model/song.ts';
import type { MenuEntry } from '../controls/context-menu.tsx';

export type NumFn = (v: number) => number;
export interface ClientPoint {
  clientX: number;
  clientY: number;
}
export type OpenMenu = (x: number, y: number, items: MenuEntry[]) => void;
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export const NO_KEYS: never[] = [];

export interface TimeAxis {
  pxPerBar: number;
  toX: NumFn;
  toBar: NumFn;
  width: number;
}

export function timeAxis(pxPerBar: number): TimeAxis {
  const toX = (bar: number) => TIMELINE_LEFT + (bar - BAR_START) * pxPerBar;
  const toBar = (x: number) => (x - TIMELINE_LEFT) / pxPerBar + BAR_START;
  return { pxPerBar, toX, toBar, width: toX(BAR_END) + TIMELINE_PADDING };
}

const SIDE_ROOM = TIMELINE_LEFT + TIMELINE_PADDING;
const shareOfSong = (bars: number) => bars / (BAR_END - BAR_START);

export function barsWide(bars: number): string {
  const share = shareOfSong(bars);
  return `calc(${share * 100}% - ${share * SIDE_ROOM}px)`;
}

export function atBar(bar: number): string {
  const share = shareOfSong(bar - BAR_START);
  return `calc(${share * 100}% + ${TIMELINE_LEFT - share * SIDE_ROOM}px)`;
}
