import { evalKeys } from '../../model/ease.ts';
import { BEAT, clamp, lerp, T0 } from '../../model/song.ts';
import type { ClipCut, Film, Move, Shot } from './types.ts';
import { isStill, type ParamId, PARAMS, worldOf } from './worlds.ts';

export type Span = Pick<Film, 'shot' | 'before' | 'after' | 'start' | 'end'>;
type MovingShot = Pick<Shot, 'world' | 'moves'>;

export function spanAt(film: Film, _time: number): Span {
  return film;
}

export function beatAt(time: number): number {
  return (time - T0) / BEAT;
}

export function progressIn(span: Span, time: number): number {
  return clamp((time - span.start) / (span.end - span.start), 0, 1);
}

export function moveOf(shot: MovingShot, param: ParamId): Move {
  const normal = worldOf(shot.world).params[param] ?? 0;
  const move = shot.moves[param] ?? { from: normal, to: normal };
  return isStill(param) ? { from: move.from, to: move.from } : move;
}

export function valueAt(shot: MovingShot, param: ParamId, progress: number): number {
  const { from, to, curve } = moveOf(shot, param);
  if (!curve) return lerp(from, to, progress);
  const { min, max } = PARAMS[param];
  return clamp(evalKeys(curve, progress), min, Math.max(max, from, to));
}

export function clipSecond(cut: ClipCut, span: Span, time: number): number {
  return cut.start + (time - span.start) * cut.speed;
}
