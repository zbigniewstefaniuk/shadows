import { createContext, use, type RefObject } from 'react';
import type { OpenMenu, TimeAxis } from './layout.ts';
import type { ScrubHandlers } from './use-scrub.ts';

interface TimelineValue {
  bodyRef: RefObject<HTMLDivElement | null>;
  axisRef: RefObject<TimeAxis>;
  scrollRef: RefObject<number>;
  scrub: ScrubHandlers;
  openMenu: OpenMenu;
}

export interface FittedAxis {
  axis: TimeAxis;
  fitPxPerBar: number;
  viewWidth: number;
}

export const TimelineContext = createContext<TimelineValue | null>(null);
export const AxisContext = createContext<FittedAxis | null>(null);

export function useTimeline(): TimelineValue {
  const timeline = use(TimelineContext);
  if (!timeline) throw new Error('This part belongs inside the timeline.');
  return timeline;
}

export function useAxis(): FittedAxis {
  const fitted = use(AxisContext);
  if (!fitted) throw new Error('This part belongs inside the timeline.');
  return fitted;
}
