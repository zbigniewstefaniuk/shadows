import { clamp, lerp } from './song.ts';
import type { Interp, Key } from './types.ts';

export type EasePreset = 'easy' | 'smooth' | 'in' | 'out' | 'linear';
export type Lerpable = number | readonly number[];
interface KeyShape<V extends Lerpable = number> {
  t: number;
  v: V;
  interp: Interp;
  o: number;
  i: number;
  speedIn?: number;
  speedOut?: number;
}

const BEZIER_STEPS = 22;

function bezierAt(s: number, p0: number, p1: number, p2: number, p3: number) {
  const r = 1 - s;
  return r * r * r * p0 + 3 * r * r * s * p1 + 3 * r * s * s * p2 + s * s * s * p3;
}

interface SpeedSegment {
  readonly from: number;
  readonly to: number;
  readonly influenceOut: number;
  readonly influenceIn: number;
  readonly slopeOut: number;
  readonly slopeIn: number;
}

function curvePositionAt(u: number, x1: number, x2: number) {
  let lo = 0;
  let hi = 1;
  for (let k = 0; k < BEZIER_STEPS; k++) {
    const s = (lo + hi) / 2;
    if (bezierAt(s, 0, x1, x2, 1) < u) lo = s;
    else hi = s;
  }
  return (lo + hi) / 2;
}

function speedSegment(u: number, { from, to, influenceOut, influenceIn, slopeOut, slopeIn }: SpeedSegment) {
  const x1 = clamp(influenceOut, 0, 1);
  const x2 = 1 - clamp(influenceIn, 0, 1);
  const s = curvePositionAt(u, x1, x2);
  return bezierAt(s, from, from + slopeOut * x1, to - slopeIn * (1 - x2), to);
}

function bez(u: number, o: number, i: number) {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  const x1 = clamp(o, 0, 1);
  const x2 = 1 - clamp(i, 0, 1);
  const bx = (s: number) => 3 * (1 - s) * (1 - s) * s * x1 + 3 * (1 - s) * s * s * x2 + s * s * s;
  let lo = 0;
  let hi = 1;
  for (let k = 0; k < 22; k++) {
    const s = (lo + hi) / 2;
    if (bx(s) < u) lo = s;
    else hi = s;
  }
  const s = (lo + hi) / 2;
  return 3 * (1 - s) * s * s + s * s * s;
}
export const EASES: Record<EasePreset, { label: string; o: number; i: number }> = {
  easy: { label: 'Easy Ease', o: 0.33, i: 0.33 },
  smooth: { label: 'Smooth', o: 0.66, i: 0.66 },
  in: { label: 'Ease In', o: 0, i: 0.66 },
  out: { label: 'Ease Out', o: 0.66, i: 0 },
  linear: { label: 'Linear', o: 0, i: 0 },
};
const lerpValue = (a: Lerpable, b: Lerpable, p: number): Lerpable =>
  typeof a === 'number' ? lerp(a, b as number, p) : a.map((x, q) => lerp(x, (b as readonly number[])[q], p));
function evalAny(keys: readonly KeyShape<Lerpable>[] | null | undefined, t: number, fallback: Lerpable): Lerpable {
  if (!keys || !keys.length) return fallback;
  const n = keys.length;
  if (t <= keys[0].t) return keys[0].v;
  if (t >= keys[n - 1].t) return keys[n - 1].v;
  let j = 0;
  let last = n - 2;
  while (j < last) {
    const middle = Math.ceil((j + last) / 2);
    if (t >= keys[middle].t) j = middle;
    else last = middle - 1;
  }
  const a = keys[j];
  const b = keys[j + 1];
  const span = b.t - a.t;
  if (span < 1e-9) return b.v;
  if (a.interp === 'hold') return a.v;
  const u = (t - a.t) / span;
  if (a.interp !== 'linear' && typeof a.v === 'number' && typeof b.v === 'number' && (a.speedOut || b.speedIn))
    return speedSegment(u, {
      from: a.v,
      to: b.v,
      influenceOut: a.o ?? 0.33,
      influenceIn: b.i ?? 0.33,
      slopeOut: (a.speedOut ?? 0) * span,
      slopeIn: (b.speedIn ?? 0) * span,
    });
  if (a.v === b.v) return a.v;
  const p = a.interp === 'linear' ? u : bez(u, a.o ?? 0.33, b.i ?? 0.33);
  return lerpValue(a.v, b.v, p);
}
export function evalKeys(keys: readonly KeyShape[] | null | undefined, t: number, fallback = 0): number {
  return evalAny(keys, t, fallback) as number;
}
interface CurvePoint {
  readonly t: number;
  readonly v: number;
}
type PlacedKey = Omit<Key, 'id'>;
interface SplitSegment {
  readonly from: Key;
  readonly middle: PlacedKey;
  readonly to: Key;
}

const midway = (a: CurvePoint, b: CurvePoint, s: number): CurvePoint => ({
  t: lerp(a.t, b.t, s),
  v: lerp(a.v, b.v, s),
});
const slopeBetween = (a: CurvePoint, b: CurvePoint) => (b.t - a.t < 1e-9 ? 0 : (b.v - a.v) / (b.t - a.t));

export function splitSegment(from: Key, to: Key, t: number): SplitSegment {
  const { interp } = from;
  if (interp !== 'ease') return { from, middle: { ...from, t, v: evalKeys([from, to], t) }, to };
  const span = to.t - from.t;
  const reachOut = clamp(from.o, 0, 1) * span;
  const reachIn = clamp(to.i, 0, 1) * span;
  const leaving = { t: from.t + reachOut, v: from.v + (from.speedOut ?? 0) * reachOut };
  const arriving = { t: to.t - reachIn, v: to.v - (to.speedIn ?? 0) * reachIn };
  const s = curvePositionAt((t - from.t) / span, (leaving.t - from.t) / span, (arriving.t - from.t) / span);
  const firstA = midway(from, leaving, s);
  const between = midway(leaving, arriving, s);
  const lastB = midway(arriving, to, s);
  const firstB = midway(firstA, between, s);
  const lastA = midway(between, lastB, s);
  const { v } = midway(firstB, lastA, s);
  const speed = slopeBetween(firstB, lastA);
  return {
    from: { ...from, o: (firstA.t - from.t) / (t - from.t) },
    middle: {
      t,
      v,
      interp,
      i: (t - firstB.t) / (t - from.t),
      o: (lastA.t - t) / (to.t - t),
      speedIn: speed,
      speedOut: speed,
    },
    to: { ...to, i: (to.t - lastB.t) / (to.t - t) },
  };
}
export function trackFrom<V extends Lerpable = number>(
  pairs: [t: number, v: V, o?: number, i?: number][],
  inf = 0.5,
): (t: number) => V {
  const keys = pairs
    .map(([t, v, o, i]): KeyShape<V> => ({ t, v, o: o ?? inf, i: i ?? inf, interp: 'ease' }))
    .sort((a, b) => a.t - b.t);
  return t => evalAny(keys, t, keys.length ? keys[0].v : 0) as V;
}
