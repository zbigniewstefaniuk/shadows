import { TIMELINE_LEFT, TIMELINE_PADDING } from '../../constants.ts';
import { BAR_START, BAR_END } from '../../model/song.ts';
import type { MenuEntry } from '../controls/context-menu.tsx';

export type NumFn = (v: number) => number;
export interface ClientPoint {
  clientX: number;
  clientY: number;
}
export type OpenKeyMenu = (x: number, y: number, ids: string[], target: string) => void;
export type OpenMenu = (x: number, y: number, items: MenuEntry[]) => void;
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export const NO_KEYS: never[] = [];

export interface TimeAxis {
  toX: NumFn;
  toBar: NumFn;
  width: number;
}

export function timeAxis(pxPerBar: number): TimeAxis {
  const toX = (bar: number) => TIMELINE_LEFT + (bar - BAR_START) * pxPerBar;
  const toBar = (x: number) => (x - TIMELINE_LEFT) / pxPerBar + BAR_START;
  return { toX, toBar, width: toX(BAR_END) + TIMELINE_PADDING };
}
