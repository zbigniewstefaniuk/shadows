import { CANVAS_CHUNK_PX, CURVE_STEP_PX } from '../../constants.ts';
import { BAR_START, BAR_END } from '../../model/song.ts';
import type { NumFn, TimeAxis } from './layout.ts';

export interface PaintedSpan {
  from: number;
  to: number;
}
export interface LaneView extends TimeAxis, PaintedSpan {}

export function spanAround({ from, to }: PaintedSpan, width: number): PaintedSpan {
  const firstChunk = Math.floor(from / CANVAS_CHUNK_PX) - 1;
  const lastChunk = Math.ceil(to / CANVAS_CHUNK_PX) + 1;
  return {
    from: Math.max(0, firstChunk * CANVAS_CHUNK_PX),
    to: Math.min(Math.floor(width), lastChunk * CANVAS_CHUNK_PX),
  };
}

export const covers = (painted: PaintedSpan, visible: PaintedSpan, width: number) =>
  painted.from <= visible.from && painted.to >= Math.min(Math.floor(width), visible.to);

export function prepCanvas(canvas: HTMLCanvasElement, { from, to }: PaintedSpan, height: number) {
  const dpr = devicePixelRatio || 1;
  const width = to - from;
  const w = Math.round(width * dpr);
  const h = Math.round(height * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
  }
  canvas.style.left = `${from}px`;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.setTransform(dpr, 0, 0, dpr, -from * dpr, 0);
  ctx.clearRect(from, 0, width, height);
  return ctx;
}

export function strokeCurve(
  ctx: CanvasRenderingContext2D,
  { toX, toBar, from, to }: LaneView,
  value: NumFn,
  toY: NumFn,
) {
  const songStart = toX(BAR_START);
  const skipped = Math.max(0, Math.floor((from - songStart) / CURVE_STEP_PX)) * CURVE_STEP_PX;
  const end = Math.min(toX(BAR_END), to);
  ctx.lineDashOffset = skipped;
  ctx.beginPath();
  for (let px = songStart + skipped; px <= end; px += CURVE_STEP_PX) ctx.lineTo(px, toY(value(toBar(px))));
  ctx.stroke();
}
