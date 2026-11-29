/* the handle on the timeline's top edge: drag it to change the timeline's height */
import type { PointerEvent as ReactPointerEvent } from 'react';
import { useStudio } from '../../store.ts';
import { clamp } from '../../model/song.ts';
import { followPointer } from './pointer.ts';

export function ResizeHandle() {
  const height = useStudio(s => s.view.tlh) || 340,
    setView = useStudio(s => s.setView);
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const y0 = e.clientY;
    followPointer(ev => setView({ tlh: clamp(height - (ev.clientY - y0), 200, 720) }));
  };
  return <div className="resize-y" onPointerDown={onPointerDown} />;
}
