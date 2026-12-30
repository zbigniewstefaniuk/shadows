import { useEffect, type RefObject } from 'react';
import { AUTOSCROLL_EDGE, AUTOSCROLL_MAX_STEP, DRAG_START_DISTANCE, TRACK_HEADER_WIDTH } from '../../constants.ts';

interface Press {
  readonly target: EventTarget;
  readonly startX: number;
  readonly startY: number;
  x: number;
  y: number;
  moved: boolean;
  frame: number;
}

function edgeStep(body: HTMLElement, x: number): number {
  const box = body.getBoundingClientRect();
  const left = box.left + TRACK_HEADER_WIDTH;
  if (x < left + AUTOSCROLL_EDGE)
    return -AUTOSCROLL_MAX_STEP * Math.min(1, (left + AUTOSCROLL_EDGE - x) / AUTOSCROLL_EDGE);
  if (x > box.right - AUTOSCROLL_EDGE)
    return AUTOSCROLL_MAX_STEP * Math.min(1, (x - (box.right - AUTOSCROLL_EDGE)) / AUTOSCROLL_EDGE);
  return 0;
}

export function useEdgeAutoScroll(bodyRef: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    let press: Press | null = null;
    const tick = () => {
      if (!press) return;
      const step = press.moved ? edgeStep(body, press.x) : 0;
      const before = body.scrollLeft;
      if (step) body.scrollLeft += step;
      if (body.scrollLeft !== before)
        press.target.dispatchEvent(
          new PointerEvent('pointermove', { clientX: press.x, clientY: press.y, bubbles: true }),
        );
      press.frame = requestAnimationFrame(tick);
    };
    const onMove = (event: PointerEvent) => {
      if (!press || !event.isTrusted) return;
      press.x = event.clientX;
      press.y = event.clientY;
      if (Math.hypot(press.x - press.startX, press.y - press.startY) > DRAG_START_DISTANCE) press.moved = true;
    };
    const onUp = () => {
      if (press) cancelAnimationFrame(press.frame);
      press = null;
    };
    const onDown = (event: PointerEvent) => {
      if (event.button !== 0 || !event.target) return;
      onUp();
      press = {
        target: event.target,
        startX: event.clientX,
        startY: event.clientY,
        x: event.clientX,
        y: event.clientY,
        moved: false,
        frame: requestAnimationFrame(tick),
      };
    };
    body.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      onUp();
      body.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [bodyRef]);
}
