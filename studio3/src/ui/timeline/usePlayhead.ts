/* the playhead line: positioned straight from the play clock, and keeps the view on it while playing */
import { useEffect, useRef, type RefObject } from 'react';
import { usePlay, playState } from '../../store.ts';
import { BAR_START, tBar } from '../../model/song.ts';
import { LEFT, HEAD, type NumFn } from './layout.ts';

/** returns the ref for the playhead element inside the scrolling timeline body */
export function usePlayhead(bodyRef: RefObject<HTMLDivElement | null>, pxPerBar: number, toX: NumFn) {
  const playheadRef = useRef<HTMLDivElement>(null);
  /* playhead follows time without re-rendering React */
  useEffect(
    () =>
      usePlay.subscribe(s => {
        if (!playheadRef.current) return;
        const x = LEFT + (tBar(s.t) - BAR_START) * pxPerBar;
        if (s.playing && bodyRef.current) {
          const body = bodyRef.current;
          if (x > body.scrollLeft + body.clientWidth - 60 || x < body.scrollLeft + LEFT)
            body.scrollLeft = x - LEFT - 80;
        }
        place(playheadRef.current, bodyRef.current, x);
      }),
    [bodyRef, pxPerBar],
  );
  /* and after every render (zoom, resize) */
  useEffect(() => {
    place(playheadRef.current, bodyRef.current, toX(tBar(playState().t)));
  });
  /* hidden while the lanes scroll it under the header column */
  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const onScroll = () => place(playheadRef.current, body, toX(tBar(playState().t)));
    body.addEventListener('scroll', onScroll, { passive: true });
    return () => body.removeEventListener('scroll', onScroll);
  }, [bodyRef, toX]);
  return playheadRef;
}

/** put the playhead at x; hide it while it is under the pinned header column */
function place(el: HTMLDivElement | null, body: HTMLDivElement | null, x: number) {
  if (!el) return;
  el.style.left = x + 'px';
  el.style.visibility = body && x < body.scrollLeft + HEAD ? 'hidden' : '';
}
