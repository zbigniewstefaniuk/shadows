import { smooth } from '../model/song.ts';
import {
  BODY_RAMP,
  BODY_STRETCH_MAX,
  MIRROR_DENSITY,
  MIRROR_GAP,
  MIRROR_PLANE_PERCENTILE,
  MIRROR_PLANE_SAMPLE_STEP,
} from '../constants.ts';

export interface MirroredBack {
  plane: number;
  share: Float32Array;
}

export function surfaceStretch(
  z: Float32Array,
  person: Float32Array,
  width: number,
  height: number,
  rampReach: number,
): Float32Array {
  const stretch = new Float32Array(z.length).fill(1);
  const pixelSize = 2 / height;
  const fallTo = (k: number, neighbour: number): number => (person[neighbour] ? Math.abs(z[k] - z[neighbour]) : 0);
  const fallAround = (k: number, distance: number): number =>
    Math.max(
      fallTo(k, k - distance),
      fallTo(k, k + distance),
      fallTo(k, k - distance * width),
      fallTo(k, k + distance * width),
    );
  for (let k = width; k < z.length; k++) {
    if (!person[k]) continue;
    const onRamp = fallAround(k, 1) > BODY_RAMP.step && fallAround(k, rampReach) > BODY_RAMP.fall;
    stretch[k] = onRamp
      ? 0
      : Math.min(BODY_STRETCH_MAX, Math.hypot(1, fallTo(k, k - 1) / pixelSize, fallTo(k, k - width) / pixelSize));
  }
  return stretch;
}

export function mirroredBack(z: Float32Array, person: Float32Array): MirroredBack {
  const bodyDepths = z.filter((_, k) => k % MIRROR_PLANE_SAMPLE_STEP === 0 && person[k] > 0).sort();
  const plane = bodyDepths[Math.floor(bodyDepths.length * MIRROR_PLANE_PERCENTILE)];
  return {
    plane,
    share: person.map(
      (inside, k) => inside * MIRROR_DENSITY * smooth((2 * (z[k] - plane) - MIRROR_GAP.from) / MIRROR_GAP.fade),
    ),
  };
}
