import { SAME_CAMERA_PLACE } from '../constants.ts';
import { moveOf, type Span, valueAt } from './timeline.ts';
import type { Neighbour } from './types.ts';
import type { ParamId } from './worlds.ts';

interface Leg {
  readonly speed: number;
  readonly seconds: number;
}

const PLACE = [
  'eyeX',
  'eyeY',
  'eyeZ',
  'lookX',
  'lookY',
  'lookZ',
  'orbit',
  'roll',
  'dive',
  'lens',
  'zoom',
  'panX',
  'panY',
  'tilt',
] as const satisfies readonly ParamId[];

function legOf({ shot, start, end }: Neighbour, param: ParamId): Leg {
  const { from, to } = moveOf(shot, param);
  const seconds = end - start;
  return { speed: (to - from) / seconds, seconds };
}

function speedBetween(first: Leg, second: Leg): number {
  if (first.speed * second.speed <= 0) return 0;
  const firstWeight = 2 * second.seconds + first.seconds;
  const secondWeight = second.seconds + 2 * first.seconds;
  return (firstWeight + secondWeight) / (firstWeight / first.speed + secondWeight / second.speed);
}

function continuesIn(first: Neighbour, second: Neighbour): boolean {
  if (first.shot.world !== second.shot.world) return false;
  return PLACE.every(
    param => Math.abs(moveOf(first.shot, param).to - moveOf(second.shot, param).from) < SAME_CAMERA_PLACE,
  );
}

export function flowingValue(span: Span, param: ParamId, progress: number): number {
  const { before, after } = span;
  const { from, to } = moveOf(span.shot, param);
  const leg = legOf(span, param);
  const speedAtCut = leg.speed * (1 + valueAt(span.shot, 'surge', 0));
  const enters = before && continuesIn(before, span) ? speedBetween(legOf(before, param), leg) : speedAtCut;
  const leaves = after && continuesIn(span, after) ? speedBetween(leg, legOf(after, param)) : speedAtCut;
  const left = 1 - progress;
  return (
    from * left * left * (1 + 2 * progress) +
    to * progress * progress * (3 - 2 * progress) +
    leg.seconds * progress * left * (enters * left - leaves * progress)
  );
}
