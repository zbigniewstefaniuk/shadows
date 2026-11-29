import { clamp, lerp } from './song.ts';
import type { Interp } from './types.ts';

/* After Effects-style temporal interpolation between keyframes.
   Each key: { t, v, interp: 'ease' | 'linear' | 'hold', o: outgoing influence 0..1, i: incoming influence 0..1 } */
export type EasePreset = 'easy' | 'smooth' | 'in' | 'out' | 'linear';
/** a value that can be interpolated: a number, or a vector of numbers (look colours) */
export type Lerpable = number | readonly number[];
/** the fields interpolation reads (project keys have more; internal tracks have no ids) */
export interface KeyShape<V extends Lerpable = number> {
  t: number;
  v: V;
  interp: Interp;
  o: number;
  i: number;
}

/** cubic-bezier ease: u in 0..1 with outgoing / incoming influence */
export function bez(u: number, o: number, i: number) {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  const x1 = clamp(o, 0, 1),
    x2 = 1 - clamp(i, 0, 1),
    bx = (s: number) => 3 * (1 - s) * (1 - s) * s * x1 + 3 * (1 - s) * s * s * x2 + s * s * s;
  let lo = 0,
    hi = 1;
  for (let k = 0; k < 22; k++) {
    const s = (lo + hi) / 2;
    if (bx(s) < u) lo = s;
    else hi = s;
  }
  const s = (lo + hi) / 2;
  return 3 * (1 - s) * s * s + s * s * s;
}
/* presets offered in the keyframe inspector */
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
  while (j < n - 2 && t >= keys[j + 1].t) j++;
  const a = keys[j],
    b = keys[j + 1],
    span = b.t - a.t;
  if (span < 1e-9) return b.v;
  if (a.interp === 'hold') return a.v;
  const u = (t - a.t) / span,
    p = a.interp === 'linear' ? u : bez(u, a.o ?? 0.33, b.i ?? 0.33);
  return lerpValue(a.v, b.v, p);
}
/** value of a keyframe track at t (keys sorted by t) */
export function evalKeys(keys: readonly KeyShape[] | null | undefined, t: number, fallback = 0): number {
  return evalAny(keys, t, fallback) as number;
}
/** a generic eased track built from plain [t, v, o?, i?] points with one default influence */
export function trackFrom<V extends Lerpable = number>(
  pairs: [t: number, v: V, o?: number, i?: number][],
  inf = 0.5,
): (t: number) => V {
  const keys = pairs
    .map(([t, v, o, i]): KeyShape<V> => ({ t, v, o: o ?? inf, i: i ?? inf, interp: 'ease' }))
    .sort((a, b) => a.t - b.t);
  return t => evalAny(keys, t, keys.length ? keys[0].v : 0) as V;
}
