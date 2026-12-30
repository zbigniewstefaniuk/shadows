import { useEffect, useRef } from 'react';
import { covers, prepCanvas, spanAround, type LaneView } from './canvas.ts';
import { useAxis, useTimeline } from './timeline-context.ts';

export type DrawLane = (ctx: CanvasRenderingContext2D, view: LaneView) => void;

export function LaneCanvas({ height, draw }: { height: number; draw: DrawLane }) {
  const { bodyRef, scrollRef } = useTimeline();
  const fitted = useAxis();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const body = bodyRef.current;
    if (!canvas || !body) return;
    const { axis, viewWidth } = fitted;
    const visible = () => ({ from: scrollRef.current, to: scrollRef.current + viewWidth });
    let painted = spanAround(visible(), axis.width);
    const paint = () => draw(prepCanvas(canvas, painted, height), { ...axis, ...painted });
    const onScroll = () => {
      if (covers(painted, visible(), axis.width)) return;
      painted = spanAround(visible(), axis.width);
      paint();
    };
    paint();
    body.addEventListener('scroll', onScroll, { passive: true });
    return () => body.removeEventListener('scroll', onScroll);
  }, [bodyRef, scrollRef, fitted, height, draw]);
  return <canvas className="lane-canvas" ref={canvasRef} />;
}
