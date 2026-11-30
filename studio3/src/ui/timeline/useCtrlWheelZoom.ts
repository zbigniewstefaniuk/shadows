import { useEffect, type RefObject } from 'react';
import { useStudio } from '../../store.ts';
import { clamp } from '../../model/song.ts';
import { MAX_PX_PER_BAR } from '../../constants.ts';

export function useCtrlWheelZoom(bodyRef: RefObject<HTMLDivElement | null>, pxPerBar: number, fitPxPerBar: number) {
  const setView = useStudio(s => s.setView);
  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setView({ pxPerBar: clamp(pxPerBar * (e.deltaY < 0 ? 1.2 : 1 / 1.2), fitPxPerBar, MAX_PX_PER_BAR) });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [bodyRef, pxPerBar, fitPxPerBar, setView]);
}
