import { bezierEase } from '../../model/ease.ts';
import { clamp, lerp } from '../../model/song.ts';
import { SWAY } from '../constants.ts';
import { flowingValue } from './flow.ts';
import { type Span, valueAt } from './timeline.ts';
import type { ParamId } from './worlds.ts';

interface GroundPoint {
  readonly x: number;
  readonly z: number;
}

function turnedAround(center: GroundPoint, point: GroundPoint, angle: number): GroundPoint {
  const across = point.x - center.x;
  const deep = point.z - center.z;
  return {
    x: center.x + across * Math.cos(angle) + deep * Math.sin(angle),
    z: center.z + deep * Math.cos(angle) - across * Math.sin(angle),
  };
}

function wave(time: number, period: number): number {
  const phase = (2 * Math.PI * time) / period;
  return 0.7 * Math.sin(phase) + 0.3 * Math.sin(phase * 1.73 + 1.1);
}

type CameraParam = 'eyeX' | 'eyeY' | 'eyeZ' | 'lookX' | 'lookY' | 'lookZ' | 'roll' | 'lens' | 'orbit' | 'arc';
type FramingParam = 'zoom' | 'panX' | 'panY' | 'tilt';
export type Camera = Readonly<Record<CameraParam | FramingParam, number>>;

export function cameraAt(span: Span, progress: number, time: number): Camera {
  const setting = (param: ParamId) => valueAt(span.shot, param, progress);
  const eased = (share: number) => bezierEase(share, setting('leaving'), setting('arriving'));
  const flow = setting('flow');
  const easedAlong = lerp(progress, eased(progress), setting('ease'));
  const along = lerp(easedAlong, progress, flow);
  const value = (param: ParamId) =>
    lerp(valueAt(span.shot, param, easedAlong), flowingValue(span, param, progress), flow);
  const orbitFrom = value('orbitFrom');
  const turning = eased(clamp((progress - orbitFrom) / (1 - orbitFrom), 0, 1));
  const orbit = orbitFrom > 0 ? valueAt(span.shot, 'orbit', turning) : value('orbit');
  const angle = (orbit * Math.PI) / 180;
  const person: GroundPoint = { x: value('personX'), z: value('personZ') };
  const eye = turnedAround(person, { x: value('eyeX'), z: value('eyeZ') }, angle);
  const look = turnedAround(person, { x: value('lookX'), z: value('lookZ') }, angle);
  const sideways = value('sway') * SWAY.sideways * wave(time, SWAY.sidewaysPeriod);
  const arc = value('arc') * 4 * along * (1 - along);
  const dive = value('dive');
  const upright = 1 - 2 * dive;
  return {
    eyeX: eye.x + sideways * Math.cos(angle),
    eyeY: (value('eyeY') + arc + value('sway') * SWAY.height * wave(time, SWAY.heightPeriod)) * upright,
    eyeZ: eye.z - sideways * Math.sin(angle),
    lookX: look.x,
    lookY: value('lookY') * upright,
    lookZ: look.z,
    roll: value('roll') + 180 * dive + value('sway') * SWAY.roll * wave(time, SWAY.rollPeriod),
    lens: value('lens'),
    orbit,
    arc,
    zoom: value('zoom'),
    panX: value('panX'),
    panY: value('panY'),
    tilt: value('tilt'),
  };
}
