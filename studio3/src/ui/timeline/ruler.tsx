import { BAR_END, SECTIONS, tBar, type SectionKind } from '../../model/song.ts';
import { LANE_HEIGHT } from '../../constants.ts';
import { usePreviewReadiness } from '../../ray-scene-frames.ts';
import { LaneCanvas, type DrawLane } from './lane-canvas.tsx';
import { LaneHead } from './lane-head.tsx';
import { atBar, barsWide } from './layout.ts';
import { useTimeline } from './timeline-context.ts';

const KIND_FILLS: Partial<Record<SectionKind, string>> = {
  drop: 'rgba(255,69,58,.16)',
  gap: 'rgba(255,255,255,.14)',
  build: 'rgba(255,159,10,.14)',
};
const sectionFill = (kind: SectionKind, index: number) =>
  KIND_FILLS[kind] ?? (index % 2 ? 'rgba(255,255,255,.03)' : 'rgba(255,255,255,0)');

const drawRuler: DrawLane = (ctx, { toX, pxPerBar }) => {
  ctx.font = '500 10px -apple-system, "Segoe UI", sans-serif';
  SECTIONS.forEach(([a, b, name, kind], index) => {
    ctx.fillStyle = sectionFill(kind, index);
    ctx.fillRect(toX(a), 0, toX(b) - toX(a), LANE_HEIGHT.ruler);
    if (toX(b) - toX(a) > 46) {
      ctx.fillStyle = 'rgba(235,235,245,.55)';
      ctx.fillText(name, toX(a) + 5, 11);
    }
  });
  const every = pxPerBar > 60 ? 1 : pxPerBar > 24 ? 2 : pxPerBar > 12 ? 4 : 8;
  for (let bar = 0; bar <= BAR_END; bar++) {
    const px = toX(bar);
    const major = bar % every === 0;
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
};

function SharpParts() {
  const parts = usePreviewReadiness(readiness => readiness.parts);
  return parts.map(({ from, to }) => {
    const start = tBar(from);
    return <i key={from} className="sharp-part" style={{ left: atBar(start), width: barsWide(tBar(to) - start) }} />;
  });
}

export function Ruler() {
  const { scrub } = useTimeline();
  return (
    <div className="ruler" {...scrub}>
      <LaneHead title="Song" meta={`${SECTIONS.length} sections · bars`} tone="ruler" />
      <LaneCanvas height={LANE_HEIGHT.ruler} draw={drawRuler} />
      <SharpParts />
    </div>
  );
}
