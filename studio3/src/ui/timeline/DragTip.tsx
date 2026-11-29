/* the value readout that follows the pointer while something is dragged */
import { useStudio } from '../../store.ts';

export function DragTip() {
  const drag = useStudio(s => s.drag);
  if (!drag) return null;
  return (
    <div className="dragtip" style={{ left: drag.x + 16, top: drag.y - 30 }}>
      {drag.text}
    </div>
  );
}
