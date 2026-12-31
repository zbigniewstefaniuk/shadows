import { FLASH_SECONDS, FOCUS_PULL, GOLDEN_RATIO_SHARE, SHUTTER_SECONDS } from '../constants.ts';
import { type Camera, cameraAt } from '../film/camera.ts';
import { continuesIn } from '../film/flow.ts';
import { fadedColor } from '../film/palettes.ts';
import { clamp, lerp } from '../../model/song.ts';
import { beatAt, progressIn, type Span, valueAt } from '../film/timeline.ts';
import type { Palette } from '../film/types.ts';
import { type ParamId, PARAMS, type ParamSpec, paramsOf, worldOf } from '../film/worlds.ts';
import type { Uniforms } from './gl.ts';
import { handJoint, poseJoints } from './pose.ts';

const PULSE_FALL = 3;
const FAR_FOCUS = 9;

function uniformName(param: ParamId): string {
  return `u${param.charAt(0).toUpperCase()}${param.slice(1)}`;
}

function isAngle(param: ParamId): boolean {
  const spec: ParamSpec = PARAMS[param];
  return spec.unit === 'degrees';
}

function beatFall(time: number): number {
  const beat = beatAt(time);
  return Math.exp(-PULSE_FALL * (beat - Math.floor(beat)));
}

function beatPulse(time: number): number {
  return 0.55 + 0.75 * beatFall(time);
}

function personDistance({ shot }: Span, camera: Camera): number {
  if (worldOf(shot.world).params.personZ === undefined) return FAR_FOCUS;
  const aheadX = camera.lookX - camera.eyeX;
  const aheadY = camera.lookY - camera.eyeY;
  const aheadZ = camera.lookZ - camera.eyeZ;
  const toPerson =
    (valueAt(shot, 'personX', 0) - camera.eyeX) * aheadX + (valueAt(shot, 'personZ', 0) - camera.eyeZ) * aheadZ;
  return Math.max(0.5, toPerson / Math.hypot(aheadX, aheadY, aheadZ));
}

function focusDistance(span: Span, camera: Camera, time: number): number {
  const { shot, start, end } = span;
  const person = personDistance(span, camera);
  const pullAt = valueAt(shot, 'rackAt', 0);
  if (pullAt <= 0) return person;
  const pullSeconds = valueAt(shot, 'rackTime', 0);
  const pulled = clamp((time - start - pullAt * (end - start)) / pullSeconds, 0, 1);
  const numbers = Math.max(FOCUS_PULL.nearest, camera.eyeZ - valueAt(shot, 'digitsZ', 0));
  return 1 / lerp(1 / numbers, 1 / person, pulled * pulled * (3 - 2 * pulled));
}

const FLASHES = ['depthFlash', 'wireFlash', 'pointFlash'] as const satisfies readonly ParamId[];

export function flashAt({ shot, start, end }: Span, time: number): number {
  const shown = FLASHES.findIndex(param => {
    const share = valueAt(shot, param, 0);
    const passed = time - start - share * (end - start);
    return share > 0 && passed >= 0 && passed < FLASH_SECONDS;
  });
  return shown + 1;
}

export function sampleTime(time: number, sample: number): number {
  return time + ((sample * GOLDEN_RATIO_SHARE) % 1) * SHUTTER_SECONDS;
}

const cameraOf = (span: Span, time: number): Camera => cameraAt(span, progressIn(span, time), time);

export function meltingCamera(from: Span, into: Span, time: number): Camera {
  if (!continuesIn(from, into)) return cameraOf(into, time);
  const camera = cameraOf(from, time);
  const across = valueAt(into.shot, 'personX', 0) - valueAt(from.shot, 'personX', 0);
  const deep = valueAt(into.shot, 'personZ', 0) - valueAt(from.shot, 'personZ', 0);
  return {
    ...camera,
    eyeX: camera.eyeX + across,
    lookX: camera.lookX + across,
    eyeZ: camera.eyeZ + deep,
    lookZ: camera.lookZ + deep,
  };
}

export function shotUniforms(span: Span, time: number, camera: Camera = cameraOf(span, time)): Uniforms {
  const progress = progressIn(span, time);
  const moved: Partial<Record<ParamId, number>> = camera;
  const values = Object.fromEntries(
    paramsOf(span.shot.world).map(param => {
      const value = moved[param] ?? valueAt(span.shot, param, progress);
      return [uniformName(param), isAngle(param) ? (value * Math.PI) / 180 : value];
    }),
  );
  const pulse = valueAt(span.shot, 'pulse', progress);
  const joints = poseJoints(valueAt(span.shot, 'arms', progress));
  const beatColor = valueAt(span.shot, 'beatColor', progress) * beatFall(time);
  return {
    ...values,
    uLight: valueAt(span.shot, 'light', progress) * (1 + pulse * (beatPulse(time) - 1)),
    uOwnColor: Math.min(1, valueAt(span.shot, 'ownColor', progress) + beatColor),
    uTime: time,
    uBeat: beatAt(time),
    uFocus: focusDistance(span, camera, time),
    uJoints: joints,
    uHand: handJoint(joints),
  };
}

export function paletteUniforms(palette: Palette, color: number): Uniforms {
  return {
    uCold: fadedColor(palette.cold, color),
    uColdDeep: fadedColor(palette.coldDeep, color),
    uHot: fadedColor(palette.hot, color),
    uHotDeep: fadedColor(palette.hotDeep, color),
    uColorShare: color,
  };
}
