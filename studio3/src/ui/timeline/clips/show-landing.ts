import { BEATS_PER_BAR, barT, fmt, fmtBar } from '../../../model/song.ts';
import type { SnapTarget } from '../../../model/snapping.ts';
import type { Clip } from '../../../model/types.ts';
import { studio } from '../../../store.ts';
import type { ClientPoint } from '../layout.ts';
import type { Landing } from './clip-drop.ts';
import { setLaneGesture } from './lane-gesture.ts';

export function showLanding(
  { clientX, clientY }: ClientPoint,
  { id, start }: Clip,
  landing: Landing,
  snappedTo: SnapTarget | undefined,
) {
  const beats = (landing.start - start) * BEATS_PER_BAR;
  setLaneGesture({ kind: 'landing', id, landing });
  studio().setDrag({
    x: clientX,
    y: clientY,
    title: 'Move clip',
    text: `bar ${fmtBar(landing.start)} · ${fmt(barT(landing.start))}`,
    delta: `Δ ${beats >= 0 ? '+' : ''}${beats.toFixed(2)} beats`,
    snappedTo,
  });
}
