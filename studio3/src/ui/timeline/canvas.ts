/* canvas helpers for the lanes that draw (ruler, audio, graph, air) */
import { BAR_START, BAR_END } from '../../model/song.ts';
import type { NumFn } from './layout.ts';

/* the canvas a lane draws on, sized to the full timeline width; returns its cleared 2D context */
export function prepCanvas(canvas: HTMLCanvasElement, width: number, height: number) {
  const dpr = devicePixelRatio || 1,
    w = Math.round(width * dpr),
    h = Math.round(height * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
  }
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  return ctx;
}

/** strokes value(bar) across the whole song, every 2 px, mapped to y by `toY` */
export function strokeCurve(ctx: CanvasRenderingContext2D, toX: NumFn, toBar: NumFn, value: NumFn, toY: NumFn) {
  ctx.beginPath();
  for (let px = toX(BAR_START); px <= toX(BAR_END); px += 2) {
    const y = toY(value(toBar(px)));
    if (px === toX(BAR_START)) ctx.moveTo(px, y);
    else ctx.lineTo(px, y);
  }
  ctx.stroke();
}
