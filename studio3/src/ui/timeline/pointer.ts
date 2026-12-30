import type { PointerEvent as ReactPointerEvent } from 'react';
import type { ClientPoint } from './layout.ts';

export function followPointer(onMove: (ev: PointerEvent) => void, onUp?: (ev: PointerEvent) => void) {
  const up = (ev: PointerEvent) => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
    if (onUp) onUp(ev);
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
}

export function scrollDrift(): () => number {
  const body = document.querySelector('.tl-body');
  const startScroll = body?.scrollLeft ?? 0;
  return () => (body?.scrollLeft ?? 0) - startScroll;
}

export function captureDrag(
  e: ReactPointerEvent<HTMLElement>,
  onMove: (dx: number, ev: PointerEvent) => void,
  onEnd: (ev: PointerEvent) => void,
) {
  e.stopPropagation();
  try {
    e.currentTarget.setPointerCapture(e.pointerId);
  } catch {}
  const el = e.currentTarget;
  const x0 = e.clientX;
  const drift = scrollDrift();
  const move = (ev: PointerEvent) => onMove(ev.clientX - x0 + drift(), ev);
  const up = (ev: PointerEvent) => {
    el.removeEventListener('pointermove', move);
    el.removeEventListener('pointerup', up);
    el.removeEventListener('pointercancel', up);
    onEnd(ev);
  };
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
}

export function lanePoint(lane: HTMLElement | null, e: ClientPoint, laneName: string): [number, number] {
  if (!lane) throw new Error(`The ${laneName} is not mounted.`);
  const r = lane.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
}
