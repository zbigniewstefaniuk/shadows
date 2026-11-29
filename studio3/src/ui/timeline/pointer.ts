/* pointer plumbing shared by the lanes: window-wide drags, captured drags and lane-local coordinates */
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { ClientPoint } from './layout.ts';

/** follows the pointer anywhere on the page until it is released */
export function followPointer(onMove: (ev: PointerEvent) => void, onUp?: (ev: PointerEvent) => void) {
  const up = (ev: PointerEvent) => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', up);
    if (onUp) onUp(ev);
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', up);
}

/* pointer drag helper with capture. begin() runs at pointer-down; its result (the start state) is passed to onMove/onEnd */
export function captureDrag<S>(
  begin: (e: ReactPointerEvent<HTMLElement>) => S,
  onMove: (dx: number, start: S, ev: PointerEvent) => void,
  onEnd?: (dx: number, start: S, ev: PointerEvent) => void,
) {
  return (e: ReactPointerEvent<HTMLElement>) => {
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* pointer already gone */
    }
    const el = e.currentTarget,
      x0 = e.clientX,
      start = begin(e);
    const move = (ev: PointerEvent) => onMove(ev.clientX - x0, start, ev);
    const up = (ev: PointerEvent) => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      if (onEnd) onEnd(ev.clientX - x0, start, ev);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
  };
}

/** the pointer's position inside `lane` (throws `<laneName> is not mounted` when it isn't) */
export function lanePoint(lane: HTMLElement | null, e: ClientPoint, laneName: string): [number, number] {
  if (!lane) throw new Error(`The ${laneName} is not mounted.`);
  const r = lane.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
}
