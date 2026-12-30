import { useRef, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { playState } from '../../store.ts';
import { setPlaying, seek } from '../../runtime.ts';
import { barT, clamp, DUR } from '../../model/song.ts';
import type { ClientPoint, TimeAxis } from './layout.ts';

export interface ScrubHandlers {
  onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerMove: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerUp: () => void;
}

export function useScrub(bodyRef: RefObject<HTMLDivElement | null>, axisRef: RefObject<TimeAxis>): ScrubHandlers {
  const scrub = useRef<{ wasPlaying: boolean } | null>(null);
  const timeAt = (e: ClientPoint) => {
    if (!bodyRef.current) throw new Error('The timeline is not mounted.');
    const r = bodyRef.current.getBoundingClientRect();
    return barT(axisRef.current.toBar(e.clientX - r.left + bodyRef.current.scrollLeft));
  };
  return {
    onPointerDown: e => {
      e.currentTarget.setPointerCapture(e.pointerId);
      const wasPlaying = playState().playing;
      if (wasPlaying) setPlaying(false);
      scrub.current = { wasPlaying };
      seek(timeAt(e));
    },
    onPointerMove: e => {
      if (scrub.current) seek(clamp(timeAt(e), 0, DUR - 0.01));
    },
    onPointerUp: () => {
      if (scrub.current && scrub.current.wasPlaying) setPlaying(true);
      scrub.current = null;
    },
  };
}
