import type { SnapSource } from '../../model/snapping.ts';
import { useStudio } from '../../store.ts';

const SNAP_LABELS: Record<SnapSource, string> = {
  playhead: 'Playhead',
  cut: 'Cut',
  key: 'Key',
  emitter: 'Emitter',
  section: 'Section',
};

export function DragTip() {
  const drag = useStudio(s => s.drag);
  if (!drag) return null;
  return (
    <div className="dragtip" style={{ left: drag.x + 16, top: drag.y - 30 }}>
      {drag.text}
      {drag.snappedTo && <span className="dragtip-snap">{SNAP_LABELS[drag.snappedTo.source]}</span>}
    </div>
  );
}
