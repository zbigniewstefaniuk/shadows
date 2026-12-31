import type { PointerEvent } from 'react';
import { DRAG_START_DISTANCE, MAIN_LANE } from '../../../constants.ts';
import { lengthOf } from '../../../model/arrange.ts';
import { clipLabel } from '../../../model/elements.ts';
import type { Clip } from '../../../model/types.ts';
import { mediaNow } from '../../../server/media.ts';
import { currentProject, studio } from '../../../store.ts';
import { captureDrag } from '../pointer.ts';
import { createSnapper } from '../snapping.ts';
import { useTimeline } from '../timeline-context.ts';
import { clipDropAt, landingOn, laneUnder, snapSpan, type ClipDrop, type Landing } from './clip-drop.ts';
import { useClipsLane } from './clips-lane-context.ts';
import { IDLE, setLaneGesture } from './lane-gesture.ts';
import { showLanding } from './show-landing.ts';

type ClipLift =
  | { phase: 'pressed' }
  | { phase: 'in-lane'; drop: ClipDrop | null }
  | { phase: 'off-lane'; landing: Landing };

function dropText(drop: ClipDrop | null): string {
  if (!drop) return 'Onto a clip: swap · between clips: move · up: onto a layer';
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

function applyLift(id: string, lift: ClipLift) {
  if (lift.phase === 'off-lane') studio().liftClip(id, lift.landing.start, lift.landing.lane);
  if (lift.phase !== 'in-lane') return;
  if (lift.drop?.kind === 'swap') studio().swapClips(id, lift.drop.id);
  if (lift.drop?.kind === 'move') studio().moveClip(id, lift.drop.gap);
}

export function useClipDrag(clip: Clip) {
  const { id, start } = clip;
  const { barAt } = useClipsLane();
  const { axisRef } = useTimeline();
  return (event: PointerEvent<HTMLElement>) => {
    const { pxPerBar } = axisRef.current;
    const { clientY } = event;
    const snap = createSnapper([id], pxPerBar);
    let lift: ClipLift = { phase: 'pressed' };
    captureDrag(
      event,
      (dx, ev) => {
        if (lift.phase === 'pressed' && Math.hypot(dx, ev.clientY - clientY) < DRAG_START_DISTANCE) return;
        const lane = laneUnder(ev) ?? MAIN_LANE;
        if (lane !== MAIN_LANE) {
          const length = lengthOf(clip);
          const { bar, target } = snapSpan(at => snap(at, ev), start + dx / pxPerBar, length);
          const landing = landingOn(currentProject().layers, lane, id, { start: bar, end: bar + length });
          lift = { phase: 'off-lane', landing };
          showLanding(ev, clip, landing, landing.start === bar ? target : undefined);
          return;
        }
        const drop = clipDropAt(currentProject().clips, id, barAt(ev));
        lift = { phase: 'in-lane', drop };
        setLaneGesture({ kind: 'lifting', id, dx, drop });
        studio().setDrag({ x: ev.clientX, y: ev.clientY, title: 'Move clip', text: dropText(drop) });
      },
      ev => {
        setLaneGesture(IDLE);
        studio().setDrag(null);
        if (ev.type === 'pointerup') applyLift(id, lift);
      },
    );
  };
}
