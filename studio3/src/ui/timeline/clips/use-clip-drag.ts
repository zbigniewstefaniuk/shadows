import type { PointerEvent } from 'react';
import { DRAG_START_DISTANCE } from '../../../constants.ts';
import { clipLabel } from '../../../model/elements.ts';
import type { Clip } from '../../../model/types.ts';
import { mediaNow } from '../../../server/media.ts';
import { currentProject, studio } from '../../../store.ts';
import { captureDrag } from '../pointer.ts';
import { clipDropAt, type ClipDrop } from './clip-drop.ts';
import { useClipsLane } from './clips-lane-context.ts';
import { IDLE, setLaneGesture } from './lane-gesture.ts';

interface ClipLift {
  phase: 'pressed' | 'lifted';
  drop: ClipDrop | null;
}

function dropText(drop: ClipDrop | null): string {
  if (!drop) return 'Onto a clip: swap · between clips: move';
  const { clips } = currentProject();
  const nameOf = (clip: Clip) => clipLabel(clip.subject, mediaNow());
  if (drop.kind === 'swap')
    return clips
      .filter(clip => clip.id === drop.id)
      .map(clip => `Swap with ${nameOf(clip)}`)
      .join();
  if (drop.gap === 0) return 'Move to the start';
  if (drop.gap === clips.length) return 'Move to the end';
  return `Move between ${nameOf(clips[drop.gap - 1])} and ${nameOf(clips[drop.gap])}`;
}

function applyDrop(id: string, drop: ClipDrop | null) {
  if (drop?.kind === 'swap') studio().swapClips(id, drop.id);
  if (drop?.kind === 'move') studio().moveClip(id, drop.gap);
}

export function useClipDrag({ id }: Clip) {
  const { barAt } = useClipsLane();
  return (event: PointerEvent<HTMLElement>) => {
    const lift: ClipLift = { phase: 'pressed', drop: null };
    captureDrag(
      event,
      (dx, ev) => {
        if (lift.phase === 'pressed' && Math.abs(dx) < DRAG_START_DISTANCE) return;
        lift.phase = 'lifted';
        lift.drop = clipDropAt(currentProject().clips, id, barAt(ev));
        setLaneGesture({ kind: 'lifting', id, dx, drop: lift.drop });
        studio().setDrag({ x: ev.clientX, y: ev.clientY, title: 'Move clip', text: dropText(lift.drop) });
      },
      ev => {
        setLaneGesture(IDLE);
        studio().setDrag(null);
        if (ev.type === 'pointerup') applyDrop(id, lift.drop);
      },
    );
  };
}
