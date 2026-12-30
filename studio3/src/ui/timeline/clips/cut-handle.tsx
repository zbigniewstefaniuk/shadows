import { motionKeysAt } from '../../../model/arrange.ts';
import { BEATS_PER_BAR, barT, fmt, fmtBar } from '../../../model/song.ts';
import type { Clip } from '../../../model/types.ts';
import { currentProject, studio } from '../../../store.ts';
import { captureDrag } from '../pointer.ts';
import { createSnapper } from '../snapping.ts';
import { useTimeline } from '../timeline-context.ts';

export function CutHandle({ index, clip }: { index: number; clip: Clip }) {
  const { toX, pxPerBar } = useTimeline();
  const tag = 'edge' + index;
  const startDrag = captureDrag(
    () => {
      const keyIds = motionKeysAt(currentProject().anim, clip.start);
      return { start: clip.start, keyIds, snap: createSnapper([clip.id, ...keyIds], pxPerBar) };
    },
    (dx, { start, keyIds, snap }, ev) => {
      const { bar, target } = snap(start + dx / pxPerBar, ev);
      studio().moveBoundary(index, bar, keyIds, tag);
      const now = currentProject().clips[index]?.start ?? bar;
      const beats = (now - start) * BEATS_PER_BAR;
      studio().setDrag({
        x: ev.clientX,
        y: ev.clientY,
        title: 'Cut',
        text: `bar ${fmtBar(now)} · ${fmt(barT(now))}`,
        delta: `Δ ${beats >= 0 ? '+' : ''}${beats.toFixed(2)} beats`,
        snappedTo: now === bar ? target : undefined,
      });
    },
    (_dx, { keyIds }) => {
      studio().settleKeys(keyIds, tag);
      studio().setDrag(null);
    },
  );
  return (
    <div
      className="edge"
      style={{ left: toX(clip.start) }}
      title="Drag to move the cut (Alt: no snapping)"
      onPointerDown={startDrag}
    />
  );
}
