/* the ruler: song sections and bar numbers; drag on it to scrub */
import { useEffect, useRef } from 'react';
import { BAR_END, SECTIONS, type SectionKind } from '../../model/song.ts';
import { prepCanvas } from './canvas.ts';
import { LANE, type NumFn } from './layout.ts';
import type { ScrubHandlers } from './useScrub.ts';
import { LaneHead } from './LaneHead.tsx';

const KIND_FILLS: Partial<Record<SectionKind, string>> = {
  drop: 'rgba(255,69,58,.16)',
  gap: 'rgba(255,255,255,.14)',
  build: 'rgba(255,159,10,.14)',
};
/** a section's background tint: drops red, gaps light, builds orange, the rest striped */
const sectionFill = (kind: SectionKind, index: number) =>
  KIND_FILLS[kind] ?? (index % 2 ? 'rgba(255,255,255,.03)' : 'rgba(255,255,255,0)');

export function Ruler({
  toX,
  width,
  pxPerBar,
  scrub,
}: {
  toX: NumFn;
  width: number;
  pxPerBar: number;
  scrub: ScrubHandlers;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!canvasRef.current) return;
    const ctx = prepCanvas(canvasRef.current, width, LANE.ruler);
    ctx.font = '500 10px -apple-system, "Segoe UI", sans-serif';
    SECTIONS.forEach(([a, b, name, kind], index) => {
      ctx.fillStyle = sectionFill(kind, index);
      ctx.fillRect(toX(a), 0, toX(b) - toX(a), LANE.ruler);
      if (toX(b) - toX(a) > 46) {
        ctx.fillStyle = 'rgba(235,235,245,.55)';
        ctx.fillText(name, toX(a) + 5, 11);
      }
    });
    /* label every bar when zoomed in, every 2nd, 4th or 8th further out; beat ticks once a bar is wide enough */
    const every = pxPerBar > 60 ? 1 : pxPerBar > 24 ? 2 : pxPerBar > 12 ? 4 : 8;
    for (let bar = 0; bar <= BAR_END; bar++) {
      const px = toX(bar),
        major = bar % every === 0;
      ctx.fillStyle = major ? 'rgba(235,235,245,.45)' : 'rgba(235,235,245,.16)';
      ctx.fillRect(px, major ? 16 : 21, 1, major ? 12 : 7);
      if (major) {
        ctx.fillStyle = 'rgba(235,235,245,.5)';
        ctx.fillText(String(bar + 1), px + 3, 25);
      }
      if (pxPerBar > 40)
        for (let q = 1; q < 4; q++) {
          ctx.fillStyle = 'rgba(235,235,245,.12)';
          ctx.fillRect(px + (q * pxPerBar) / 4, 24, 1, 4);
        }
    }
  }, [toX, width, pxPerBar]);
  return (
    <div className="ruler" {...scrub}>
      <LaneHead title="Song" meta={`${SECTIONS.length} sections · bars`} tone="ruler" />
      <canvas ref={canvasRef} />
    </div>
  );
}
