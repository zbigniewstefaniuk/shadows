import { useEffect, useEffectEvent, useRef, type RefObject } from 'react';
import { usePlay, playState, type PlayState } from '../../store.ts';
import { tBar } from '../../model/song.ts';
import type { TimeAxis } from './layout.ts';
import { PLAYHEAD_PAGE_EDGE, PLAYHEAD_PAGE_LEAD, TIMELINE_LEFT, TRACK_HEADER_WIDTH } from '../../constants.ts';

export function usePlayhead(bodyRef: RefObject<HTMLDivElement | null>, scrollRef: RefObject<number>, axis: TimeAxis) {
  const playheadRef = useRef<HTMLDivElement>(null);
  const startInView = useEffectEvent(() => {
    const play = playState();
    if (bodyRef.current) keepInView(bodyRef.current, axis.toX(tBar(play.t)), play);
  });
  useEffect(() => startInView(), []);
  useEffect(() => {
    const body = bodyRef.current;
    const playhead = playheadRef.current;
    if (!body || !playhead) return;
    const place = () => {
      const x = axis.toX(tBar(playState().t));
      playhead.style.transform = `translateX(${x}px)`;
      playhead.style.visibility = x < scrollRef.current + TRACK_HEADER_WIDTH ? 'hidden' : 'visible';
    };
    place();
    body.addEventListener('scroll', place, { passive: true });
    const stopFollowing = usePlay.subscribe(play => {
      if (!body.matches(':active')) keepInView(body, axis.toX(tBar(play.t)), play);
      place();
    });
    return () => {
      body.removeEventListener('scroll', place);
      stopFollowing();
    };
  }, [bodyRef, scrollRef, axis]);
  return playheadRef;
}

function keepInView(body: HTMLDivElement, x: number, { playing }: PlayState) {
  const right = body.scrollLeft + body.clientWidth - (playing ? PLAYHEAD_PAGE_EDGE : 0);
  if (x >= body.scrollLeft + TIMELINE_LEFT && x <= right) return;
  scrollNow(body, playing ? x - TIMELINE_LEFT - PLAYHEAD_PAGE_LEAD : x - (TIMELINE_LEFT + body.clientWidth) / 2);
}

function scrollNow(body: HTMLDivElement, scrollLeft: number) {
  body.scrollLeft = scrollLeft;
  body.dispatchEvent(new Event('scroll'));
}
