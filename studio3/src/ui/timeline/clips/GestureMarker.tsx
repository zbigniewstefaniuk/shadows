import { useTimeline } from '../TimelineContext.ts';
import { useClipsLane } from './ClipsLaneContext.ts';

export function GestureMarker() {
  const { toX } = useTimeline();
  const { gesture } = useClipsLane();
  if (gesture.kind === 'cutting') return <div className="blade-line" style={{ left: toX(gesture.bar) }} />;
  if (gesture.kind === 'lifting' && gesture.drop?.kind === 'move')
    return <div className="drop-line" style={{ left: toX(gesture.drop.bar) }} />;
  if (gesture.kind === 'dropping' && gesture.drop.kind === 'insert') {
    const { from, to } = gesture.drop;
    return (
      <div className="drop-band" style={{ left: toX(from), width: toX(to) - toX(from) }}>
        New clip
      </div>
    );
  }
  return null;
}
