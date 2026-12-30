import { useEffect, useEffectEvent, useRef, type RefObject } from 'react';
import { usePlay, playState, type PlayState } from '../../store.ts';
import { tBar } from '../../model/song.ts';
import { type NumFn } from './layout.ts';
import { PLAYHEAD_PAGE_EDGE, PLAYHEAD_PAGE_LEAD, TIMELINE_LEFT, TRACK_HEADER_WIDTH } from '../../constants.ts';

export function usePlayhead(bodyRef: RefObject<HTMLDivElement | null>, toX: NumFn) {
  const playheadRef = useRef<HTMLDivElement>(null);
  const startInView = useEffectEvent(() => {
    const play = playState();
    if (bodyRef.current) keepInView(bodyRef.current, toX(tBar(play.t)), play);
  });
  useEffect(() => startInView(), []);
  useEffect(
    () =>
      usePlay.subscribe(s => {
        if (!playheadRef.current) return;
        const x = toX(tBar(s.t));
        if (bodyRef.current && !bodyRef.current.matches(':active')) keepInView(bodyRef.current, x, s);
        place(playheadRef.current, bodyRef.current, x);
      }),
    [bodyRef, toX],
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

function keepInView(body: HTMLDivElement, x: number, { playing }: PlayState) {
  const right = body.scrollLeft + body.clientWidth - (playing ? PLAYHEAD_PAGE_EDGE : 0);
  if (x >= body.scrollLeft + TIMELINE_LEFT && x <= right) return;
  body.scrollLeft = playing ? x - TIMELINE_LEFT - PLAYHEAD_PAGE_LEAD : x - (TIMELINE_LEFT + body.clientWidth) / 2;
}

function place(el: HTMLDivElement | null, body: HTMLDivElement | null, x: number) {
  if (!el) return;
  el.style.left = x + 'px';
  el.style.visibility = body && x < body.scrollLeft + TRACK_HEADER_WIDTH ? 'hidden' : '';
}
