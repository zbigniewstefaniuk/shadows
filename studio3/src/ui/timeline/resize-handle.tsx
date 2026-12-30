import type { PointerEvent as ReactPointerEvent } from 'react';
import { useStudio } from '../../store.ts';
import { TIMELINE_HEIGHT } from '../../constants.ts';
import { clamp } from '../../model/song.ts';
import { followPointer } from './pointer.ts';

export function ResizeHandle() {
  const height = useStudio(s => s.view.tlh);
  const setView = useStudio(s => s.setView);
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const y0 = e.clientY;
    followPointer(ev => setView({ tlh: clamp(height - (ev.clientY - y0), TIMELINE_HEIGHT.min, TIMELINE_HEIGHT.max) }));
  };
  return <div className="resize-y" onPointerDown={onPointerDown} />;
}
