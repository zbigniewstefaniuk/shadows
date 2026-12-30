import type { PointerEvent } from 'react';
import { studio, useProject } from '../../store.ts';
import { BAR_END, BAR_START, BEATS_PER_BAR, clamp, fmtBar } from '../../model/song.ts';
import { SAME_BAR } from '../../constants.ts';
import { startKeyDrag } from './key-drag.ts';
import { animatedPaths } from './labels.ts';
import { atBar, barsWide } from './layout.ts';
import { captureDrag } from './pointer.ts';
import { createSnapper } from './snapping.ts';
import { useTimeline } from './timeline-context.ts';
import { useSelectedKeyIds } from './use-timeline-state.ts';

export function StretchBar() {
  const { axisRef } = useTimeline();
  const selectedKeyIds = useSelectedKeyIds();
  const anim = useProject(p => p.anim);
  if (selectedKeyIds.length < 2) return null;
  const selected = new Set(selectedKeyIds);
  const keys = animatedPaths(anim).flatMap(path => anim[path].filter(key => selected.has(key.id)));
  const start = Math.min(...keys.map(key => key.t));
  const end = Math.max(...keys.map(key => key.t));
  if (keys.length < 2 || end - start <= SAME_BAR) return null;
  const ids = keys.map(key => key.id);
  const tag = 'stretch' + ids[0];
  const stretch = (side: 'l' | 'r', event: PointerEvent<HTMLElement>) => {
    const { pxPerBar } = axisRef.current;
    const base = keys.map(({ id, t, v }) => ({ id, t, v }));
    const snap = createSnapper(ids, pxPerBar);
    const anchor = side === 'r' ? start : end;
    const grabbed = side === 'r' ? end : start;
    captureDrag(
      event,
      (dx, ev) => {
        const { bar, target } = snap(grabbed + dx / pxPerBar, ev);
        const edge = clamp(bar, BAR_START, BAR_END);
        const factor = (edge - anchor) / (grabbed - anchor);
        if (!(factor > 0.02)) return;
        studio().stretchKeys(base, anchor, factor, tag);
        studio().setDrag({
          x: ev.clientX,
          y: ev.clientY,
          title: `Stretch ${keys.length} keys`,
          text: `× ${factor.toFixed(2)} · ${(Math.abs(edge - anchor) * BEATS_PER_BAR).toFixed(2)} beats long`,
          delta: `${factor >= 1 ? 'slower' : 'faster'} · anchored at bar ${fmtBar(anchor)} (Alt: no snapping)`,
          snappedTo: edge === bar ? target : undefined,
        });
      },
      () => {
        studio().settleKeys(ids, tag);
        studio().setDrag(null);
      },
    );
  };
  return (
    <div
      className="stretch"
      style={{ left: atBar(start), width: barsWide(end - start) }}
      title="Drag to move the selected keys · drag an end to stretch them in time"
      onPointerDown={event => {
        if (event.button !== 0) return;
        event.stopPropagation();
        const { pxPerBar } = axisRef.current;
        startKeyDrag({ event, ids, anchorId: ids[0], valuePath: null, pxPerBar, valuePerPx: 0 });
      }}
    >
      <div className="stretch-h l" title="Stretch from the right end" onPointerDown={e => stretch('l', e)} />
      <span className="stretch-label">
        {keys.length} keys · {Number(((end - start) * BEATS_PER_BAR).toFixed(2))} beats
      </span>
      <div className="stretch-h r" title="Stretch from the left end" onPointerDown={e => stretch('r', e)} />
    </div>
  );
}
