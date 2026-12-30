import { SNAP_REACH_PX } from '../../constants.ts';
import { snapTargets, snapTo, type Snapped } from '../../model/snapping.ts';
import { tBar } from '../../model/song.ts';
import { currentProject, playState, studio } from '../../store.ts';

interface SnapModifiers {
  altKey: boolean;
}
export type Snapper = (bar: number, modifiers?: SnapModifiers) => Snapped;

export function createSnapper(movingIds: readonly string[], pxPerBar: number): Snapper {
  const targets = snapTargets(currentProject(), tBar(playState().t), movingIds);
  return (bar, modifiers) =>
    snapTo(bar, targets, modifiers?.altKey ? 'off' : studio().view.snap, SNAP_REACH_PX / pxPerBar);
}
