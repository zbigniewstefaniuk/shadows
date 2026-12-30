import type { PointerEvent } from 'react';
import { motionKeysAt } from '../../../model/arrange.ts';
import { BEATS_PER_BAR, barT, fmt, fmtBar } from '../../../model/song.ts';
import type { Clip } from '../../../model/types.ts';
import { currentProject, studio } from '../../../store.ts';
import { atBar } from '../layout.ts';
import { captureDrag } from '../pointer.ts';
import { createSnapper } from '../snapping.ts';
import { useTimeline } from '../timeline-context.ts';

export function CutHandle({ index, clip }: { index: number; clip: Clip }) {
  const { axisRef } = useTimeline();
  const tag = 'edge' + index;
  const startDrag = (event: PointerEvent<HTMLElement>) => {
    const { pxPerBar } = axisRef.current;
    const keyIds = motionKeysAt(currentProject().anim, clip.start);
    const snap = createSnapper([clip.id, ...keyIds], pxPerBar);
    captureDrag(
      event,
      (dx, ev) => {
        const { bar, target } = snap(clip.start + dx / pxPerBar, ev);
        studio().moveBoundary(index, bar, keyIds, tag);
        const now = currentProject().clips[index]?.start ?? bar;
        const beats = (now - clip.start) * BEATS_PER_BAR;
        studio().setDrag({
          x: ev.clientX,
          y: ev.clientY,
          title: 'Cut',
          text: `bar ${fmtBar(now)} · ${fmt(barT(now))}`,
          delta: `Δ ${beats >= 0 ? '+' : ''}${beats.toFixed(2)} beats`,
          snappedTo: now === bar ? target : undefined,
        });
      },
      () => {
        studio().settleKeys(keyIds, tag);
        studio().setDrag(null);
      },
    );
  };
  return (
    <div
      className="edge"
      style={{ left: atBar(clip.start) }}
      title="Drag to move the cut (Alt: no snapping)"
      onPointerDown={startDrag}
    />
  );
}
