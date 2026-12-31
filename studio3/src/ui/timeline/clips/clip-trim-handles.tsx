import type { PointerEvent } from 'react';
import { findClip } from '../../../model/layers.ts';
import { BEATS_PER_BAR, barT, fmt, fmtBar } from '../../../model/song.ts';
import type { Clip } from '../../../model/types.ts';
import { currentProject, studio } from '../../../store.ts';
import { captureDrag } from '../pointer.ts';
import { createSnapper } from '../snapping.ts';
import { useTimeline } from '../timeline-context.ts';

const EDGES = ['start', 'end'] as const;

export function ClipTrimHandles({ clip }: { clip: Clip }) {
  const { axisRef } = useTimeline();
  const startTrim = (edge: (typeof EDGES)[number], event: PointerEvent<HTMLElement>) => {
    const { pxPerBar } = axisRef.current;
    const from = clip[edge];
    const snap = createSnapper([clip.id], pxPerBar);
    studio().select('clip', clip.id);
    captureDrag(
      event,
      (dx, ev) => {
        const { bar, target } = snap(from + dx / pxPerBar, ev);
        studio().trimLayerClip(clip.id, edge, bar, `trim-${edge}-${clip.id}`);
        const now = findClip(currentProject(), clip.id)?.[edge] ?? bar;
        const beats = (now - from) * BEATS_PER_BAR;
        studio().setDrag({
          x: ev.clientX,
          y: ev.clientY,
          title: edge === 'start' ? 'Clip start' : 'Clip end',
          text: `bar ${fmtBar(now)} · ${fmt(barT(now))}`,
          delta: `Δ ${beats >= 0 ? '+' : ''}${beats.toFixed(2)} beats`,
          snappedTo: now === bar ? target : undefined,
        });
      },
      () => studio().setDrag(null),
    );
  };
  return EDGES.map(edge => (
    <div
      key={edge}
      className={`clip-trim ${edge}`}
      title="Drag to trim (Alt: no snapping)"
      onPointerDown={event => startTrim(edge, event)}
    />
  ));
}
