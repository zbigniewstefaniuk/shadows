import { useEffect, useRef, type RefObject } from 'react';
import { usePlay, playState } from '../../store.ts';
import { BAR_START, tBar } from '../../model/song.ts';
import { type NumFn } from './layout.ts';
import { TIMELINE_LEFT, TRACK_HEADER_WIDTH } from '../../constants.ts';

export function usePlayhead(bodyRef: RefObject<HTMLDivElement | null>, pxPerBar: number, toX: NumFn) {
  const playheadRef = useRef<HTMLDivElement>(null);
  useEffect(
    () =>
      usePlay.subscribe(s => {
        if (!playheadRef.current) return;
        const x = TIMELINE_LEFT + (tBar(s.t) - BAR_START) * pxPerBar;
        if (s.playing && bodyRef.current) {
          const body = bodyRef.current;
          if (x > body.scrollLeft + body.clientWidth - 60 || x < body.scrollLeft + TIMELINE_LEFT)
            body.scrollLeft = x - TIMELINE_LEFT - 80;
        }
        place(playheadRef.current, bodyRef.current, x);
      }),
    [bodyRef, pxPerBar],
  );
  useEffect(() => {
    place(playheadRef.current, bodyRef.current, toX(tBar(playState().t)));
  });
  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const onScroll = () => place(playheadRef.current, body, toX(tBar(playState().t)));
    body.addEventListener('scroll', onScroll, { passive: true });
    return () => body.removeEventListener('scroll', onScroll);
  }, [bodyRef, toX]);
  return playheadRef;
}

function place(el: HTMLDivElement | null, body: HTMLDivElement | null, x: number) {
  if (!el) return;
  el.style.left = x + 'px';
  el.style.visibility = body && x < body.scrollLeft + TRACK_HEADER_WIDTH ? 'hidden' : '';
}
