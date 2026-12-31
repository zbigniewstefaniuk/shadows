import type { PointerEvent } from 'react';
import { DRAG_START_DISTANCE, MAIN_LANE } from '../../../constants.ts';
import { lengthOf } from '../../../model/arrange.ts';
import { layerOf } from '../../../model/layers.ts';
import type { Clip } from '../../../model/types.ts';
import { currentProject, studio } from '../../../store.ts';
import { followPointer, scrollDrift } from '../pointer.ts';
import { createSnapper } from '../snapping.ts';
import { useTimeline } from '../timeline-context.ts';
import { landingOn, laneUnder, snapSpan, type Landing } from './clip-drop.ts';
import { IDLE, setLaneGesture } from './lane-gesture.ts';
import { showLanding } from './show-landing.ts';

function applyLanding(id: string, { lane, start }: Landing) {
  if (lane === MAIN_LANE) studio().lowerClip(id, start);
  else studio().moveLayerClip(id, start, lane);
}

export function useLayerClipDrag(clip: Clip) {
  const { axisRef } = useTimeline();
  return (event: PointerEvent<HTMLElement>) => {
    const { clientX, clientY } = event;
    const { pxPerBar } = axisRef.current;
    const drift = scrollDrift();
    const snap = createSnapper([clip.id], pxPerBar);
    const homeLane = layerOf(currentProject(), clip.id)?.id ?? MAIN_LANE;
    let landing: Landing | null = null;
    followPointer(
      ev => {
        const dx = ev.clientX - clientX + drift();
        if (!landing && Math.hypot(dx, ev.clientY - clientY) < DRAG_START_DISTANCE) return;
        const length = lengthOf(clip);
        const { bar, target } = snapSpan(at => snap(at, ev), clip.start + dx / pxPerBar, length);
        landing = landingOn(currentProject().layers, laneUnder(ev) ?? homeLane, clip.id, {
          start: bar,
          end: bar + length,
        });
        showLanding(ev, clip, landing, landing.start === bar ? target : undefined);
      },
      ev => {
        setLaneGesture(IDLE);
        studio().setDrag(null);
        if (landing && ev.type === 'pointerup') applyLanding(clip.id, landing);
      },
    );
  };
}
