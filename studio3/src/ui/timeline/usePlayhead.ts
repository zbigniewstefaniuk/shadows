/* the playhead line: positioned straight from the play clock, and keeps the view on it while playing */
import { useEffect, useRef, type RefObject } from 'react';
import { usePlay, playState } from '../../store.ts';
import { BAR_START, tBar } from '../../model/song.ts';
import { PAD, type NumFn } from './layout.ts';

/** returns the ref for the playhead element inside the scrolling timeline body */
export function usePlayhead(bodyRef: RefObject<HTMLDivElement | null>, pxPerBar: number, toX: NumFn) {
  const playheadRef = useRef<HTMLDivElement>(null);
  /* playhead follows time without re-rendering React */
  useEffect(
    () =>
      usePlay.subscribe(s => {
        if (!playheadRef.current) return;
        const x = PAD + (tBar(s.t) - BAR_START) * pxPerBar;
        playheadRef.current.style.left = x + 'px';
        if (s.playing && bodyRef.current) {
          const body = bodyRef.current;
          if (x > body.scrollLeft + body.clientWidth - 60 || x < body.scrollLeft) body.scrollLeft = x - 80;
        }
      }),
    [bodyRef, pxPerBar],
  );
  /* and after every render (zoom, resize) */
  useEffect(() => {
    if (playheadRef.current) playheadRef.current.style.left = toX(tBar(playState().t)) + 'px';
  });
  return playheadRef;
}
