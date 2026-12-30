import { BASE_SIZE, MAX_PARTICLES, VIDEO_OVERSCAN, VIDEO_PLAIN_GAIN, VIDEO_PUSH_STACK } from '../constants.ts';
import type { TargetData } from '../engine/engine.ts';
import { newTarget, r2u, r2v, setParticle } from './sampling.ts';

export interface RgbdInfo {
  stack?: number;
  gain?: number;
}

export function videoPlane(aspect: number, rgbd: RgbdInfo | null): TargetData {
  const target = newTarget();
  const kind = (rgbd ? (rgbd.stack === VIDEO_PUSH_STACK ? 20 : 10) : 2) + aspect;
  const span = 1 + 2 * VIDEO_OVERSCAN;
  const size = Math.round(BASE_SIZE * span);
  for (let i = 0; i < MAX_PARTICLES; i++)
    setParticle(target, i, {
      x: r2u(i) * span - VIDEO_OVERSCAN,
      y: r2v(i) * span - VIDEO_OVERSCAN,
      z: 0,
      w: kind,
      r: 128,
      g: 128,
      b: 128,
      size,
    });
  target.gain = rgbd && rgbd.gain ? rgbd.gain : VIDEO_PLAIN_GAIN;
  return target;
}
