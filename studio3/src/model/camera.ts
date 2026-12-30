import { BEAT, DUR, clamp } from './song.ts';
import { CAMP } from './project.ts';
import type { CameraMove, ClipPlace, PictureTarget, TargetLayout, Transition, Vec3 } from './types.ts';
import {
  CAMERA_AIM_HEIGHT,
  CAMERA_COVER_CURVE,
  CAMERA_COVER_HALF_HEIGHT,
  CAMERA_FLOAT,
  CAMERA_FULL_MOVE_SECONDS,
  CAMERA_FULL_HANDOVER_TRAVEL,
  CAMERA_HANDOVER_SECONDS,
  CAMERA_MAX_TURN_RADIANS,
  CAMERA_MIN_DISTANCE,
  CAMERA_MOVE_GAIN,
  CAMERA_SAME_SIDE_RADIANS,
  CAMERA_START_AZIMUTH,
  GOLDEN_ANGLE_RADIANS,
  NEBULA_SUBJECT,
  PLANE_HALF_WIDTH,
  TARGET_CAMERA,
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
  aimX: number;
  aimZ: number;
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
  place?: ClipPlace;
  targets?: PictureTarget[];
}

export interface CameraSettings {
  aspect: number;
  fillPercent: number;
  floatAmount: (t: number) => number;
  floatSpeed: number;
}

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

const FLOAT_WAVES = CAMERA_FLOAT.frequenciesHz.map((hz, harmonic) => ({
  weight: CAMERA_FLOAT.weights[harmonic] ?? 0,
  radiansPerSecond: 2 * Math.PI * hz,
  harmonic,
}));

function floatWave(time: number, channel: number): number {
  let sum = 0;
  for (const { weight, radiansPerSecond, harmonic } of FLOAT_WAVES) {
    const phase = (channel * FLOAT_WAVES.length + harmonic) * GOLDEN_ANGLE_RADIANS;
    sum += weight * Math.sin(radiansPerSecond * time + phase);
  }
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

export function cameraInImage(pose: CameraPose, motion: Float64Array): Vec3 {
  const cosElevation = Math.cos(pose.elevation);
  const eye = [
    pose.aimX + pose.distance * Math.sin(pose.azimuth) * cosElevation,
    pose.height + pose.distance * Math.sin(pose.elevation),
    pose.aimZ + pose.distance * Math.cos(pose.azimuth) * cosElevation,
  ];
  const offsetX = eye[0] - motion[3];
  const offsetY = eye[1] - motion[7];
  const offsetZ = eye[2] - motion[11];
  const scaleSquared = motion[0] * motion[0] + motion[4] * motion[4] + motion[8] * motion[8] || 1;
  return [
    (motion[0] * offsetX + motion[4] * offsetY + motion[8] * offsetZ) / scaleSquared,
    (motion[1] * offsetX + motion[5] * offsetY + motion[9] * offsetZ) / scaleSquared,
    (motion[2] * offsetX + motion[6] * offsetY + motion[10] * offsetZ) / scaleSquared,
  ];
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
  const startsPath = i === 0;
  const endsPath = i + 1 === count - 1;
  const reachBefore = k1.time - before.time;
  const reachAfter = after.time - k0.time;
  const holdStart = 2 * s3 - 3 * s2 + 1;
  const pushStart = (s3 - 2 * s2 + s) * span;
  const holdEnd = -2 * s3 + 3 * s2;
  const pushEnd = (s3 - s2) * span;
  const blend = (v0: number, v1: number, earlier: number, later: number) => {
    const slope0 = startsPath ? (v1 - v0) / span : (v1 - earlier) / reachBefore;
    const slope1 = endsPath ? (v1 - v0) / span : (later - v0) / reachAfter;
    return holdStart * v0 + pushStart * slope0 + holdEnd * v1 + pushEnd * slope1;
  };
  return {
    azimuth: blend(k0.azimuth, k1.azimuth, before.azimuth, after.azimuth),
    elevation: blend(k0.elevation, k1.elevation, before.elevation, after.elevation),
    distance: blend(k0.distance, k1.distance, before.distance, after.distance),
    height: blend(k0.height, k1.height, before.height, after.height),
    roll: blend(k0.roll, k1.roll, before.roll, after.roll),
    lens: blend(k0.lens, k1.lens, before.lens, after.lens),
    turn: blend(k0.turn, k1.turn, before.turn, after.turn),
    aimX: k0.aimX,
    aimZ: k0.aimZ,
  };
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
    const lengthShare = Math.min(1, (clipEnd(clip) - clip.t0) / CAMERA_FULL_MOVE_SECONDS);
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
  const travelBetween = (a: ShotPose, b: ShotPose): number =>
    Math.hypot(b.distance - a.distance, (b.turn - a.turn) * a.distance);
  const handoverWindow = (from: CameraClip, to: CameraClip, travel: number): [number, number] => {
    const cut = to.t0;
    const transition = to.trans.kind !== 'none' || to.subject !== from.subject;
    const halfHandover = CAMERA_HANDOVER_SECONDS / 2;
    const earlyStart = halfHandover * Math.min(1, travel / CAMERA_FULL_HANDOVER_TRAVEL);
    const before = Math.max(transition ? to.trans.lead * BEAT : BEAT, earlyStart);
    const after = Math.max(transition ? Math.max(0.25, to.trans.beats) * BEAT : BEAT, halfHandover);
    return [Math.max(cut - before, (clipMiddle(from) + cut) / 2), Math.min(cut + after, (cut + clipMiddle(to)) / 2)];
  };
  const mirrors: number[] = [];
  clips.forEach((clip, index) => {
    const previous = clips[index - 1];
    const leftAt = previous ? movePose(previous, 'end').turn * mirrors[index - 1] : 0;
    const startsAcross = !isFlyIn(clip) && leftAt * movePose(clip, 'start').turn < 0;
    mirrors.push(startsAcross && Math.abs(leftAt) > CAMERA_SAME_SIDE_RADIANS ? -1 : 1);
  });
  const mirrored = (pose: ShotPose, index: number): ShotPose => ({
    ...pose,
    turn: pose.turn * mirrors[index],
    roll: pose.roll * mirrors[index],
  });
  const keys: CameraKey[] = [];
  let azimuth = CAMERA_START_AZIMUTH;
  let lastTime = 0;
  const key = (time: number, pose: ShotPose, index: number) => {
    azimuth += shotOf(clips[index]).orbitSpeed * mirrors[index] * (time - lastTime);
    lastTime = time;
    keys.push({ time, azimuth, height: CAMERA_AIM_HEIGHT, aimX: 0, aimZ: 0, ...pose });
  };
  const average = (a: ShotPose, b: ShotPose): ShotPose => {
    const mixed = { ...a };
    for (const field of SHOT_FIELDS) mixed[field] = (a[field] + b[field]) / 2;
    return mixed;
  };
  key(0, movePose(clips[0], 'start'), 0);
  clips.forEach((clip, index) => {
    key(clipMiddle(clip), mirrored(shotOf(clip).middle, index), index);
    const end = mirrored(movePose(clip, 'end'), index);
    const next = clips[index + 1];
    if (!next) {
      key(clipEnd(clip), end, index);
      return;
    }
    const nextStart = mirrored(movePose(next, 'start'), index + 1);
    if (isFlyIn(clip) || isFlyIn(next)) {
      key(clipEnd(clip), average(end, nextStart), index);
      return;
    }
    const [handoverStart, handoverEnd] = handoverWindow(clip, next, travelBetween(end, nextStart));
    key(handoverStart, end, index);
    key(handoverEnd, nextStart, index + 1);
  });
  return (t: number): CameraPose => {
    const pose = hermite(keys, t);
    const amount = settings.floatAmount(t) / 100;
    if (amount > 0) addCameraFloat(pose, t * settings.floatSpeed, amount);
    pose.distance = Math.max(CAMERA_MIN_DISTANCE, pose.distance);
    return pose;
  };
}

export interface TargetFlightSettings extends CameraSettings {
  layout: TargetLayout;
  spacing: number;
  flySeconds: number;
  pull: number;
  bank: number;
}

export interface TargetFlight {
  camAt: (t: number) => CameraPose;
  placeAt: (t: number) => ClipPlace;
}

interface Stop {
  centre: number;
  x: number;
  y: number;
  z: number;
  azimuth: number;
  distance: number;
}

interface Move {
  start: number;
  end: number;
  from: ClipPlace;
  to: ClipPlace;
}

const WHOLE_PICTURE: PictureTarget = { x: 0, y: 0, zoom: 1, angle: 0 };
const DEGREES = Math.PI / 180;
const smoother = (s: number) => s * s * s * (s * (6 * s - 15) + 10);
const mix = (a: number, b: number, share: number) => a + (b - a) * share;

function autoPlace(layout: TargetLayout, spot: number, spacing: number): ClipPlace {
  if (layout === 'row') return { x: spot * spacing, y: 0, z: 0, turn: 0 };
  if (layout === 'helix') {
    const radius = spacing / TARGET_CAMERA.helixTurnRadians;
    const angle = spot * TARGET_CAMERA.helixTurnRadians;
    return {
      x: radius * Math.sin(angle),
      y: spot * spacing * TARGET_CAMERA.helixRiseShare,
      z: radius * Math.cos(angle) - radius,
      turn: angle / DEGREES,
    };
  }
  const place: ClipPlace = { x: 0, y: 0, z: 0, turn: 0 };
  if (layout === 'stack') return place;
  for (let step = 1; step <= spot; step++) {
    const heading = step * GOLDEN_ANGLE_RADIANS;
    place.x += spacing * Math.sin(heading);
    place.y += spacing * TARGET_CAMERA.scatterRiseShare * Math.cos(2 * heading);
    place.z += spacing * Math.cos(heading);
  }
  place.turn = (Math.sin(spot * GOLDEN_ANGLE_RADIANS) * TARGET_CAMERA.scatterTurnRadians) / DEGREES;
  return place;
}

export function clipPlaces(clips: readonly CameraClip[], layout: TargetLayout, spacing: number): ClipPlace[] {
  const places: ClipPlace[] = [];
  let spot = -1;
  clips.forEach((clip, index) => {
    const previous = clips[index - 1];
    const sharesSpot = !!previous && previous.subject === clip.subject && clip.trans.kind === 'none';
    if (!sharesSpot) spot++;
    places.push(clip.place ?? (sharesSpot ? places[index - 1] : autoPlace(layout, spot, spacing)));
  });
  return places;
}

export function buildTargetFlight(clips: readonly CameraClip[], settings: TargetFlightSettings): TargetFlight {
  const places = clipPlaces(clips, settings.layout, settings.spacing);
  const stops: Stop[] = [];
  const moves: Move[] = [];
  clips.forEach((clip, index) => {
    const place = places[index];
    const turn = place.turn * DEGREES;
    const end = Math.min(clip.t1, DUR + 1);
    const lead = clip.trans.lead * BEAT;
    const length = Math.max(0.25, clip.trans.beats) * BEAT;
    const arrival = index === 0 ? 0 : clip.t0 + (length - lead) / 2;
    const targets = clip.targets?.length ? clip.targets : [WHOLE_PICTURE];
    targets.forEach((target, order) => {
      const across = target.x * PLANE_HALF_WIDTH;
      stops.push({
        centre: order === 0 ? arrival : clip.t0 + (order * (end - clip.t0)) / targets.length,
        x: place.x + across * Math.cos(turn),
        y: place.y + target.y,
        z: place.z - across * Math.sin(turn),
        azimuth: turn + target.angle * DEGREES,
        distance: TARGET_CAMERA.distance / target.zoom,
      });
    });
    if (index > 0 && place !== places[index - 1])
      moves.push({ start: clip.t0 - lead, end: clip.t0 + length, from: places[index - 1], to: place });
  });
  const flightHalf = (index: number) => {
    const before = stops[index].centre - stops[index - 1].centre;
    const after = index + 1 < stops.length ? stops[index + 1].centre - stops[index].centre : settings.flySeconds;
    return Math.max(1e-3, Math.min(settings.flySeconds, before, after) / 2);
  };
  const pull = settings.pull / 100;
  const bank = settings.bank / 100;
  const poseAt = (stop: Stop): CameraPose => ({
    azimuth: stop.azimuth,
    elevation: TARGET_CAMERA.elevationRadians,
    distance: stop.distance,
    height: stop.y + CAMERA_AIM_HEIGHT,
    roll: 0,
    lens: TARGET_CAMERA.lens,
    turn: 0,
    aimX: stop.x,
    aimZ: stop.z,
  });
  const flightPose = (from: Stop, to: Stop, share: number): CameraPose => {
    const eased = smoother(share);
    const arc = Math.sin(Math.PI * share);
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const separation = Math.hypot(dx, dy, dz);
    const azimuth = mix(from.azimuth, to.azimuth, eased);
    const sideways = separation > 1e-6 ? (dx * Math.cos(azimuth) - dz * Math.sin(azimuth)) / separation : 0;
    return {
      azimuth,
      elevation: TARGET_CAMERA.elevationRadians + arc * pull * TARGET_CAMERA.liftRadians * Math.min(1, separation),
      distance: mix(from.distance, to.distance, eased) + arc * pull * separation * TARGET_CAMERA.pullShare,
      height: mix(from.y, to.y, eased) + CAMERA_AIM_HEIGHT,
      roll: -arc * bank * TARGET_CAMERA.bankRadians * sideways,
      lens: TARGET_CAMERA.lens,
      turn: 0,
      aimX: mix(from.x, to.x, eased),
      aimZ: mix(from.z, to.z, eased),
    };
  };
  const steadyPose = (t: number): CameraPose => {
    let index = 0;
    while (index + 1 < stops.length && t >= stops[index + 1].centre - flightHalf(index + 1)) index++;
    if (index === 0) return poseAt(stops[0]);
    const half = flightHalf(index);
    const share = (t - (stops[index].centre - half)) / (2 * half);
    return share >= 1 ? poseAt(stops[index]) : flightPose(stops[index - 1], stops[index], share);
  };
  return {
    camAt(t) {
      const pose = steadyPose(t);
      const amount = settings.floatAmount(t) / 100;
      if (amount > 0) addCameraFloat(pose, t * settings.floatSpeed, amount);
      return pose;
    },
    placeAt(t) {
      let current = places[0];
      for (const move of moves) {
        if (t < move.start) break;
        if (t >= move.end) {
          current = move.to;
          continue;
        }
        const share = smoother((t - move.start) / (move.end - move.start));
        return {
          x: mix(move.from.x, move.to.x, share),
          y: mix(move.from.y, move.to.y, share),
          z: mix(move.from.z, move.to.z, share),
          turn: mix(move.from.turn, move.to.turn, share),
        };
      }
      return current;
    },
  };
}
