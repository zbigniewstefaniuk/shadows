import { BEAT, DUR, clamp } from './song.ts';
import { CAMP } from './project.ts';
import type { CameraMove, Transition } from './types.ts';
import {
  CAMERA_AIM_HEIGHT,
  CAMERA_COVER_CURVE,
  CAMERA_COVER_HALF_HEIGHT,
  CAMERA_FLOAT,
  CAMERA_FULL_MOVE_SECONDS,
  CAMERA_HANDOVER_SECONDS,
  CAMERA_MAX_TURN_RADIANS,
  CAMERA_MIN_DISTANCE,
  CAMERA_MIN_MOVE_SHARE,
  CAMERA_MOVE_GAIN,
  CAMERA_START_AZIMUTH,
  GOLDEN_ANGLE_RADIANS,
  NEBULA_SUBJECT,
  PLANE_HALF_WIDTH,
} from '../constants.ts';
import { isElementSubject } from './elements.ts';

export interface CameraPose {
  azimuth: number;
  elevation: number;
  distance: number;
  height: number;
  roll: number;
  lens: number;
  turn: number;
}

interface CameraKey extends CameraPose {
  time: number;
}

interface ShotPose {
  elevation: number;
  distance: number;
  turn: number;
  lens: number;
  roll: number;
}

interface Shot {
  start: ShotPose;
  middle: ShotPose;
  end: ShotPose;
  orbitSpeed: number;
}

export interface CameraClip {
  camera: CameraMove;
  subject: string;
  trans: Transition;
  t0: number;
  t1: number;
}

export interface CameraSettings {
  aspect: number;
  fillPercent: number;
  floatAmount: (t: number) => number;
  floatSpeed: number;
}

const POSE_FIELDS = ['azimuth', 'elevation', 'distance', 'height', 'roll', 'lens', 'turn'] as const;
const SHOT_FIELDS = ['elevation', 'distance', 'turn', 'lens', 'roll'] as const;
const floatsInPlace = (subject: string) => subject === NEBULA_SUBJECT || isElementSubject(subject);
const FLOAT_WEIGHT_TOTAL = CAMERA_FLOAT.weights.reduce((sum, weight) => sum + weight, 0);

const shotPose = (values: readonly number[]): ShotPose => ({
  elevation: values[0],
  distance: values[1],
  turn: values[2],
  lens: values[3],
  roll: values[4],
});

function floatWave(time: number, channel: number): number {
  let sum = 0;
  CAMERA_FLOAT.frequenciesHz.forEach((hz, harmonic) => {
    const phase = (channel * CAMERA_FLOAT.frequenciesHz.length + harmonic) * GOLDEN_ANGLE_RADIANS;
    sum += (CAMERA_FLOAT.weights[harmonic] ?? 0) * Math.sin(2 * Math.PI * hz * time + phase);
  });
  return sum / FLOAT_WEIGHT_TOTAL;
}

function addCameraFloat(pose: CameraPose, time: number, amount: number): void {
  const sway = amount * CAMERA_FLOAT.swayRadians * floatWave(time, 0);
  pose.azimuth += sway;
  pose.turn += sway;
  pose.elevation += amount * CAMERA_FLOAT.riseRadians * floatWave(time, 1);
  pose.distance *= 1 + amount * CAMERA_FLOAT.breatheShare * floatWave(time, 2);
  pose.height += amount * CAMERA_FLOAT.liftUnits * floatWave(time, 3);
  pose.roll += amount * CAMERA_FLOAT.rollRadians * floatWave(time, 4);
}

export function cameraInImage(pose: CameraPose, motion: Float64Array): number[] {
  const cosElevation = Math.cos(pose.elevation);
  const eye = [
    pose.distance * Math.sin(pose.azimuth) * cosElevation,
    pose.height + pose.distance * Math.sin(pose.elevation),
    pose.distance * Math.cos(pose.azimuth) * cosElevation,
  ];
  const offset = [eye[0] - motion[3], eye[1] - motion[7], eye[2] - motion[11]];
  const scaleSquared = motion[0] ** 2 + motion[4] ** 2 + motion[8] ** 2 || 1;
  return [0, 1, 2].map(
    axis => (motion[axis] * offset[0] + motion[4 + axis] * offset[1] + motion[8 + axis] * offset[2]) / scaleSquared,
  );
}

function coverShot(shot: Shot, cover: number, fill: number): Shot {
  const halfHeight = (pose: ShotPose) => pose.distance * Math.tan((pose.lens * Math.PI) / 360);
  const top = Math.max(halfHeight(shot.start), halfHeight(shot.middle), halfHeight(shot.end));
  if (top <= cover || fill <= 0) return shot;
  const fit = (pose: ShotPose): ShotPose => {
    const coverDistance =
      (cover * Math.pow(halfHeight(pose) / top, CAMERA_COVER_CURVE)) / Math.tan((pose.lens * Math.PI) / 360);
    return { ...pose, distance: pose.distance + (coverDistance - pose.distance) * fill };
  };
  return { ...shot, start: fit(shot.start), middle: fit(shot.middle), end: fit(shot.end) };
}

function hermite(keys: readonly CameraKey[], t: number): CameraPose {
  const first = keys[0];
  const count = keys.length;
  if (count === 1 || t <= first.time) return { ...first };
  let i = 0;
  while (i < count - 2 && t >= keys[i + 1].time) i++;
  const k0 = keys[i];
  const k1 = keys[i + 1];
  const span = k1.time - k0.time;
  if (span < 1e-6) return { ...k0 };
  const before = keys[Math.max(0, i - 1)];
  const after = keys[Math.min(count - 1, i + 2)];
  const s = clamp((t - k0.time) / span, 0, 1);
  const s2 = s * s;
  const s3 = s2 * s;
  const pose = { ...k0 };
  for (const field of POSE_FIELDS) {
    const slope0 = i === 0 ? (k1[field] - k0[field]) / span : (k1[field] - before[field]) / (k1.time - before.time);
    const slope1 =
      i + 1 === count - 1 ? (k1[field] - k0[field]) / span : (after[field] - k0[field]) / (after.time - k0.time);
    pose[field] =
      (2 * s3 - 3 * s2 + 1) * k0[field] +
      (s3 - 2 * s2 + s) * span * slope0 +
      (-2 * s3 + 3 * s2) * k1[field] +
      (s3 - s2) * span * slope1;
  }
  return pose;
}

export function buildCameraPath(clips: readonly CameraClip[], settings: CameraSettings): (t: number) => CameraPose {
  const fill = clamp(settings.fillPercent / 100, 0, 1);
  const cover = Math.min(CAMERA_COVER_HALF_HEIGHT, (CAMERA_COVER_HALF_HEIGHT * PLANE_HALF_WIDTH) / settings.aspect);
  const framed = new Map<CameraMove, Shot>();
  const shotOf = (clip: CameraClip): Shot => {
    const preset = CAMP[clip.camera] || CAMP.float;
    const base: Shot = {
      start: shotPose(preset.s),
      middle: shotPose(preset.m),
      end: shotPose(preset.e),
      orbitSpeed: preset.az,
    };
    if (floatsInPlace(clip.subject)) return base;
    let shot = framed.get(clip.camera);
    if (!shot) {
      shot = coverShot(base, cover, fill);
      framed.set(clip.camera, shot);
    }
    return shot;
  };
  const clipEnd = (clip: CameraClip) => Math.min(clip.t1, DUR + 1);
  const clipMiddle = (clip: CameraClip) => (clip.t0 + clipEnd(clip)) / 2;
  const isFlyIn = (clip: CameraClip) => clip.camera === 'fly-in';
  const movePose = (clip: CameraClip, end: 'start' | 'end'): ShotPose => {
    const shot = shotOf(clip);
    if (isFlyIn(clip)) return shot[end];
    const lengthShare = clamp((clipEnd(clip) - clip.t0) / CAMERA_FULL_MOVE_SECONDS, CAMERA_MIN_MOVE_SHARE, 1);
    const share = lengthShare * CAMERA_MOVE_GAIN;
    const scaled = { ...shot[end] };
    for (const field of SHOT_FIELDS)
      scaled[field] = shot.middle[field] + (shot[end][field] - shot.middle[field]) * share;
    const widest = Math.max(shot.start.distance, shot.middle.distance, shot.end.distance);
    scaled.distance = Math.min(scaled.distance, widest);
    scaled.turn = clamp(scaled.turn, -CAMERA_MAX_TURN_RADIANS, CAMERA_MAX_TURN_RADIANS);
    scaled.lens = shot[end].lens;
    return scaled;
  };
  const handoverWindow = (from: CameraClip, to: CameraClip): [number, number] => {
    const cut = to.t0;
    const transition = to.trans.kind !== 'none' || to.subject !== from.subject;
    const halfHandover = CAMERA_HANDOVER_SECONDS / 2;
    const before = Math.max(transition ? to.trans.lead * BEAT : BEAT, halfHandover);
    const after = Math.max(transition ? Math.max(0.25, to.trans.beats) * BEAT : BEAT, halfHandover);
    return [Math.max(cut - before, (clipMiddle(from) + cut) / 2), Math.min(cut + after, (cut + clipMiddle(to)) / 2)];
  };
  const keys: CameraKey[] = [];
  let azimuth = CAMERA_START_AZIMUTH;
  let lastTime = 0;
  const key = (time: number, pose: ShotPose, clip: CameraClip) => {
    azimuth += shotOf(clip).orbitSpeed * (time - lastTime);
    lastTime = time;
    keys.push({ time, azimuth, height: CAMERA_AIM_HEIGHT, ...pose });
  };
  const average = (a: ShotPose, b: ShotPose): ShotPose => {
    const mixed = { ...a };
    for (const field of SHOT_FIELDS) mixed[field] = (a[field] + b[field]) / 2;
    return mixed;
  };
  key(0, movePose(clips[0], 'start'), clips[0]);
  clips.forEach((clip, index) => {
    key(clipMiddle(clip), shotOf(clip).middle, clip);
    const next = clips[index + 1];
    if (!next) {
      key(clipEnd(clip), movePose(clip, 'end'), clip);
      return;
    }
    if (isFlyIn(clip) || isFlyIn(next)) {
      key(clipEnd(clip), average(movePose(clip, 'end'), movePose(next, 'start')), clip);
      return;
    }
    const [handoverStart, handoverEnd] = handoverWindow(clip, next);
    key(handoverStart, movePose(clip, 'end'), clip);
    key(handoverEnd, movePose(next, 'start'), next);
  });
  return (t: number): CameraPose => {
    const pose = hermite(keys, t);
    const amount = settings.floatAmount(t) / 100;
    if (amount > 0) addCameraFloat(pose, t * settings.floatSpeed, amount);
    pose.distance = Math.max(CAMERA_MIN_DISTANCE, pose.distance);
    return pose;
  };
}
