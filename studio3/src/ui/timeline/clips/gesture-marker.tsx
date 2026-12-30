import { atBar, barsWide } from '../layout.ts';
import { useLaneGesture } from './lane-gesture.ts';

export function GestureMarker() {
  const gesture = useLaneGesture();
  if (gesture.kind === 'cutting') return <div className="blade-line" style={{ left: atBar(gesture.bar) }} />;
  if (gesture.kind === 'lifting' && gesture.drop?.kind === 'move')
    return <div className="drop-line" style={{ left: atBar(gesture.drop.bar) }} />;
  if (gesture.kind === 'dropping' && gesture.drop.kind === 'insert') {
    const { from, to } = gesture.drop;
    return (
      <div className="drop-band" style={{ left: atBar(from), width: barsWide(to - from) }}>
        New clip
      </div>
    );
  }
  return null;
}
