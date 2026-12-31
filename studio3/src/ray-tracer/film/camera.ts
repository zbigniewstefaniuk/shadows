import { bezierEase } from '../../model/ease.ts';
import { clamp, lerp } from '../../model/song.ts';
import { SWAY } from '../constants.ts';
import { flowingValue } from './flow.ts';
import { moveOf, type Span, valueAt } from './timeline.ts';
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

const CAMERA_SETTINGS: ReadonlySet<ParamId> = new Set([
  'eyeX',
  'eyeY',
  'eyeZ',
  'lookX',
  'lookY',
  'lookZ',
  'roll',
  'lens',
  'orbit',
  'sway',
  'dive',
  'zoom',
  'panX',
  'panY',
  'tilt',
]);

export const isCameraSetting = (param: ParamId): boolean => CAMERA_SETTINGS.has(param);

function easedShare({ shot }: Span, share: number): number {
  return bezierEase(share, valueAt(shot, 'leaving', 0), valueAt(shot, 'arriving', 0));
}

function easedAlong(span: Span, progress: number): number {
  return lerp(progress, easedShare(span, progress), valueAt(span.shot, 'ease', 0));
}

export function cameraSettingAt(span: Span, param: ParamId, progress: number): number {
  const { shot } = span;
  if (moveOf(shot, param).curve) return valueAt(shot, param, progress);
  const orbitFrom = param === 'orbit' ? valueAt(shot, 'orbitFrom', 0) : 0;
  if (orbitFrom > 0) {
    const turning = clamp((progress - orbitFrom) / (1 - orbitFrom), 0, 1);
    return valueAt(shot, param, easedShare(span, turning));
  }
  const flow = valueAt(shot, 'flow', 0);
  return lerp(valueAt(shot, param, easedAlong(span, progress)), flowingValue(span, param, progress), flow);
}

export function cameraAt(span: Span, progress: number, time: number): Camera {
  const value = (param: ParamId) => cameraSettingAt(span, param, progress);
  const along = lerp(easedAlong(span, progress), progress, value('flow'));
  const orbit = value('orbit');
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
