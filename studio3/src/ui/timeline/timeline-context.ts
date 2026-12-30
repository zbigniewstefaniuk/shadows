import { createContext, use } from 'react';
import type { OpenKeyMenu, OpenMenu, TimeAxis } from './layout.ts';
import type { ScrubHandlers } from './use-scrub.ts';

interface TimelineValue extends TimeAxis {
  pxPerBar: number;
  fitPxPerBar: number;
  scrub: ScrubHandlers;
  openMenu: OpenMenu;
  openKeyMenu: OpenKeyMenu;
}

export const TimelineContext = createContext<TimelineValue | null>(null);

export function useTimeline(): TimelineValue {
  const timeline = use(TimelineContext);
  if (!timeline) throw new Error('This part belongs inside the timeline.');
  return timeline;
}
