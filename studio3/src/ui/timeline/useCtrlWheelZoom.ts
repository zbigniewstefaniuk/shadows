/* Ctrl/Cmd + wheel over the timeline zooms the time axis */
import { useEffect, type RefObject } from 'react';
import { useStudio } from '../../store.ts';
import { clamp } from '../../model/song.ts';
import { MAX_PX_PER_BAR } from './layout.ts';

export function useCtrlWheelZoom(bodyRef: RefObject<HTMLDivElement | null>, pxPerBar: number, fitPxPerBar: number) {
  const setView = useStudio(s => s.setView);
  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    /* a native listener: React's wheel listener is passive, so it couldn't stop the browser's own zoom */
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setView({ pxPerBar: clamp(pxPerBar * (e.deltaY < 0 ? 1.2 : 1 / 1.2), fitPxPerBar, MAX_PX_PER_BAR) });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [bodyRef, pxPerBar, fitPxPerBar, setView]);
}
