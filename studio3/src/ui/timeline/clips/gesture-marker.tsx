import { MAIN_LANE, NEW_LAYER_LANE } from '../../../constants.ts';
import { atBar, barsWide } from '../layout.ts';
import { useLaneGesture } from './lane-gesture.ts';

const landingText = (lane: string) => {
  if (lane === MAIN_LANE) return 'Into the main lane';
  return lane === NEW_LAYER_LANE ? 'On a new layer' : 'Here';
};

function DropBand({ from, to, text }: { from: number; to: number; text: string }) {
  return (
    <div className="drop-band" style={{ left: atBar(from), width: barsWide(to - from) }}>
      {text}
    </div>
  );
}

export function GestureMarker({ lane }: { lane: string }) {
  const gesture = useLaneGesture();
  if (gesture.kind === 'cutting' && gesture.lane === lane)
    return <div className="blade-line" style={{ left: atBar(gesture.bar) }} />;
  if (gesture.kind === 'lifting' && lane === MAIN_LANE && gesture.drop?.kind === 'move')
    return <div className="drop-line" style={{ left: atBar(gesture.drop.bar) }} />;
  if (gesture.kind === 'landing' && gesture.landing.lane === lane)
    return <DropBand from={gesture.landing.start} to={gesture.landing.end} text={landingText(lane)} />;
  if (gesture.kind !== 'dropping') return null;
  const { drop } = gesture;
  if (drop.kind === 'insert' && gesture.lane === lane)
    return <DropBand from={drop.from} to={drop.to} text="New clip" />;
  if (drop.kind === 'layer' && (drop.layerId ?? NEW_LAYER_LANE) === lane)
    return <DropBand from={drop.from} to={drop.to} text={drop.layerId ? 'New clip' : 'On a new layer'} />;
  return null;
}
