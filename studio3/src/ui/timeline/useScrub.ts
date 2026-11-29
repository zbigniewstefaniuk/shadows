/* scrubbing on the ruler and the audio lane: pauses while dragging, resumes on release */
import { useRef, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { playState } from '../../store.ts';
import { setPlaying, seek } from '../../runtime.ts';
import { barT, clamp, DUR } from '../../model/song.ts';
import type { ClientPoint, NumFn } from './layout.ts';

/** pointer handlers to spread onto a scrubbable lane */
export interface ScrubHandlers {
  onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerMove: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerUp: () => void;
}

export function useScrub(bodyRef: RefObject<HTMLDivElement | null>, toBar: NumFn): ScrubHandlers {
  /** set while scrubbing; `wasPlaying` resumes playback on release */
  const scrub = useRef<{ wasPlaying: boolean } | null>(null);
  /** the pointer's x on the whole (scrolled) timeline */
  const timelineX = (e: ClientPoint) => {
    if (!bodyRef.current) throw new Error('The timeline is not mounted.');
    const r = bodyRef.current.getBoundingClientRect();
    return e.clientX - r.left + bodyRef.current.scrollLeft;
  };
  return {
    onPointerDown: e => {
      e.currentTarget.setPointerCapture(e.pointerId);
      const wasPlaying = playState().playing;
      if (wasPlaying) setPlaying(false);
      scrub.current = { wasPlaying };
      seek(barT(toBar(timelineX(e))));
    },
    onPointerMove: e => {
      if (scrub.current) seek(clamp(barT(toBar(timelineX(e))), 0, DUR - 0.01));
    },
    onPointerUp: () => {
      if (scrub.current && scrub.current.wasPlaying) setPlaying(true);
      scrub.current = null;
    },
  };
}
