import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { MAX_PX_PER_BAR, TIMELINE_LEFT, ZOOM_PER_WHEEL_PX, ZOOM_WHEEL_LIMIT } from '../../constants.ts';
import { clamp, tBar } from '../../model/song.ts';
import { playState, useStudio } from '../../store.ts';
import { timeAxis } from './layout.ts';

interface ShownRange {
  pxPerBar: number;
  scrollLeft: number;
}

function restingAnchor(body: HTMLElement, { pxPerBar, scrollLeft }: ShownRange): number {
  const playheadX = timeAxis(pxPerBar).toX(tBar(playState().t)) - scrollLeft;
  const inView = playheadX >= TIMELINE_LEFT && playheadX <= body.clientWidth;
  return inView ? playheadX : (TIMELINE_LEFT + body.clientWidth) / 2;
}

export function useAnchoredZoom(bodyRef: RefObject<HTMLDivElement | null>, pxPerBar: number, fitPxPerBar: number) {
  const setView = useStudio(s => s.setView);
  const pointerAnchor = useRef<number | null>(null);
  const shown = useRef<ShownRange>({ pxPerBar, scrollLeft: 0 });

  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const before = shown.current;
    if (before.pxPerBar !== pxPerBar) {
      const anchor = pointerAnchor.current ?? restingAnchor(body, before);
      const bar = timeAxis(before.pxPerBar).toBar(before.scrollLeft + anchor);
      body.scrollLeft = timeAxis(pxPerBar).toX(bar) - anchor;
      pointerAnchor.current = null;
    }
    shown.current = { pxPerBar, scrollLeft: body.scrollLeft };
  }, [bodyRef, pxPerBar]);

  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const onScroll = () => {
      shown.current.scrollLeft = body.scrollLeft;
    };
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const notch = clamp(event.deltaY, -ZOOM_WHEEL_LIMIT, ZOOM_WHEEL_LIMIT);
      const wanted = clamp(pxPerBar * Math.exp(-notch * ZOOM_PER_WHEEL_PX), fitPxPerBar, MAX_PX_PER_BAR);
      if (wanted === pxPerBar) return;
      pointerAnchor.current = Math.max(TIMELINE_LEFT, event.clientX - body.getBoundingClientRect().left);
      setView({ pxPerBar: wanted === fitPxPerBar ? 0 : wanted });
    };
    body.addEventListener('scroll', onScroll, { passive: true });
    body.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      body.removeEventListener('scroll', onScroll);
      body.removeEventListener('wheel', onWheel);
    };
  }, [bodyRef, pxPerBar, fitPxPerBar, setView]);
}
