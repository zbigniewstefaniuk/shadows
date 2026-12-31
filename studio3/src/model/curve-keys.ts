import { CURVE_INFLUENCE, SAME_BAR } from '../constants.ts';
import { splitSegment } from './ease.ts';
import { uid } from './project.ts';
import type { Key } from './types.ts';

export function smoothSpeeds(previous: Key | undefined, key: Key, next: Key | undefined) {
  if (!previous || !next) return { speedIn: 0, speedOut: 0 };
  const slopeBefore = (key.v - previous.v) / Math.max(SAME_BAR, key.t - previous.t);
  const slopeAfter = (next.v - key.v) / Math.max(SAME_BAR, next.t - key.t);
  if (slopeBefore * slopeAfter <= 0) return { speedIn: 0, speedOut: 0 };
  const through = (next.v - previous.v) / Math.max(SAME_BAR, next.t - previous.t);
  const limit = 3 * Math.min(Math.abs(slopeBefore), Math.abs(slopeAfter));
  const speed = Math.sign(through) * Math.min(Math.abs(through), limit);
  return { speedIn: speed, speedOut: speed };
}

const smoothed = (previous: Key | undefined, key: Key, next: Key | undefined): Key => ({
  ...key,
  o: CURVE_INFLUENCE,
  i: CURVE_INFLUENCE,
  ...smoothSpeeds(previous, key, next),
});

export function putOnCurve(keys: readonly Key[], bar: number, value: number): Key[] {
  const next = keys.findIndex(({ t }) => t > bar);
  if (next > 0) {
    const { from, middle, to } = splitSegment(keys[next - 1], keys[next], bar);
    const key = { ...middle, id: uid('k'), v: value };
    const isOnCurve = Math.abs(middle.v - value) < Number.EPSILON;
    return [...keys.slice(0, next - 1), from, isOnCurve ? key : smoothed(from, key, to), to, ...keys.slice(next + 1)];
  }
  const outer = { id: uid('k'), t: bar, v: value, interp: 'ease', o: CURVE_INFLUENCE, i: CURVE_INFLUENCE } as const;
  if (next === 0) return [outer, ...keys];
  return [...keys, outer];
}
