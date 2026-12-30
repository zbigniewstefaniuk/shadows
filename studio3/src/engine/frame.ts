import { type Engine, type GpuTarget, type ScreenShaft } from './engine.ts';
import { DUR, smooth, fadeOutGain } from '../model/song.ts';
import { emitterLive, type Compiled, type CompiledEmitter, type FrameState, type Shaft } from '../model/derive.ts';
import { BASE_PARTICLES, DEPTH_REFERENCE_DISTANCE, PASS_JITTER } from '../constants.ts';
import type { Vec3 } from '../model/types.ts';
import { LOGO_EMITTER_SUBJECT } from '../model/elements.ts';
type Mat4 = Float32Array;

function persp(f: number, a: number, n: number, fa: number): Mat4 {
  const t = 1 / Math.tan(f / 2);
  const nf = 1 / (n - fa);
  return new Float32Array([t / a, 0, 0, 0, 0, t, 0, 0, 0, 0, (fa + n) * nf, -1, 0, 0, 2 * fa * n * nf, 0]);
}
function lookAt(e: Vec3, c: Vec3, u: Vec3): Mat4 {
  let zx = e[0] - c[0];
  let zy = e[1] - c[1];
  let zz = e[2] - c[2];
  let l = Math.hypot(zx, zy, zz);
  zx /= l;
  zy /= l;
  zz /= l;
  let xx = u[1] * zz - u[2] * zy;
  let xy = u[2] * zx - u[0] * zz;
  let xz = u[0] * zy - u[1] * zx;
  l = Math.hypot(xx, xy, xz);
  xx /= l;
  xy /= l;
  xz /= l;
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;
  return new Float32Array([
    xx,
    yx,
    zx,
    0,
    xy,
    yy,
    zy,
    0,
    xz,
    yz,
    zz,
    0,
    -(xx * e[0] + xy * e[1] + xz * e[2]),
    -(yx * e[0] + yy * e[1] + yz * e[2]),
    -(zx * e[0] + zy * e[1] + zz * e[2]),
    1,
  ]);
}
function mul4(a: Mat4, b: Mat4): Mat4 {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
  return o;
}
export interface CamMats {
  viewProjection: Mat4;
  pxs: number;
  dist: number;
  eye: Vec3;
  motion: number[][];
  centre: Vec3;
  focus: number;
  fd?: number;
}
export function camMats(compiled: Compiled, t: number, width: number, height: number): CamMats {
  const { azimuth: az, elevation: el, distance: dist, height: ty, roll, lens: fov, aimX, aimZ } = compiled.camAt(t);
  const ce = Math.cos(el);
  const eye: Vec3 = [aimX + dist * Math.sin(az) * ce, ty + dist * Math.sin(el), aimZ + dist * Math.cos(az) * ce];
  const view = lookAt(
    eye,
    [aimX, ty, aimZ],
    [Math.sin(roll) * Math.cos(az), Math.cos(roll), -Math.sin(roll) * Math.sin(az)],
  );
  const projection = persp((fov * Math.PI) / 180, width / height, 0.03, 80);
  const motion = compiled.motionAt(t);
  return {
    viewProjection: mul4(projection, view),
    pxs: height / (2 * Math.tan((fov * Math.PI) / 360)),
    dist,
    eye,
    motion,
    centre: [motion[0][3], motion[1][3], motion[2][3]],
    focus: compiled.val('focus', t),
  };
}
const eyeLocal = (cm: CamMats) => {
  const motion = cm.motion;
  const d = [0, 1, 2].map(i => cm.eye[i] - motion[i][3]);
  const s2 = motion[0][0] ** 2 + motion[1][0] ** 2 + motion[2][0] ** 2 || 1;
  return [0, 1, 2].map(j => (motion[0][j] * d[0] + motion[1][j] * d[1] + motion[2][j] * d[2]) / s2);
};
const project = (viewProjection: Mat4, p: number[]): [number, number] => {
  const x = viewProjection[0] * p[0] + viewProjection[4] * p[1] + viewProjection[8] * p[2] + viewProjection[12];
  const y = viewProjection[1] * p[0] + viewProjection[5] * p[1] + viewProjection[9] * p[2] + viewProjection[13];
  const w = viewProjection[3] * p[0] + viewProjection[7] * p[1] + viewProjection[11] * p[2] + viewProjection[15];
  return w > 0.05 ? [0.5 + (0.5 * x) / w, 0.5 + (0.5 * y) / w] : [0.5, 0.55];
};
const toWorld = (motion: number[][], p: number[]) =>
  [0, 1, 2].map(i => motion[i][0] * p[0] + motion[i][1] * p[1] + motion[i][2] * p[2] + motion[i][3]);
const projectLocal = (cm: CamMats, p: number[]) => project(cm.viewProjection, toWorld(cm.motion, p));
function screenShafts(cm: CamMats, shafts: Shaft[], aspect: number): ScreenShaft[] {
  const span = (a: [number, number], b: [number, number]) => Math.hypot((a[0] - b[0]) * aspect, a[1] - b[1]);
  return shafts.map(shaft => {
    const dx = shaft.to[0] - shaft.from[0];
    const dy = shaft.to[1] - shaft.from[1];
    const length = Math.hypot(dx, dy) || 1;
    const across = (p: number[], width: number) => [p[0] - (dy / length) * width, p[1] + (dx / length) * width, p[2]];
    const from = projectLocal(cm, shaft.from);
    const to = projectLocal(cm, shaft.to);
    return {
      from,
      to,
      widthFrom: span(from, projectLocal(cm, across(shaft.from, shaft.widthFrom))),
      widthTo: span(to, projectLocal(cm, across(shaft.to, shaft.widthTo))),
      power: shaft.power,
      billow: shaft.billow,
    };
  });
}

function focusDist(cm: CamMats, g: GpuTarget | undefined, depth: number): number {
  const fp = g?.fp;
  if (!fp) return cm.dist - 0.2;
  const z1 = fp[2] * depth;
  const s = Math.max(DEPTH_REFERENCE_DISTANCE - z1, 0.2) / Math.max(DEPTH_REFERENCE_DISTANCE - fp[2], 0.2);
  const q = [fp[0] * s, fp[1] * s, z1];
  const motion = cm.motion;
  const w = [0, 1, 2].map(i => motion[i][0] * q[0] + motion[i][1] * q[1] + motion[i][2] * q[2] + motion[i][3]);
  const viewProjection = cm.viewProjection;
  return Math.max(
    0.1,
    viewProjection[3] * w[0] + viewProjection[7] * w[1] + viewProjection[11] * w[2] + viewProjection[15],
  );
}

export interface FrameOptions {
  sub?: number;
  count?: number;
  fps?: number;
  still?: boolean;
  passes?: number;
}
interface Sample {
  slot: number;
  t: number;
  frameState: FrameState;
  formReady: boolean;
  emittersReady: boolean[];
}

export function drawFrame(
  engine: Engine,
  compiled: Compiled,
  gpuTargets: Record<string, GpuTarget>,
  t: number,
  { sub = 1, count = BASE_PARTICLES / 4, fps = 60, still = false, passes = 1 }: FrameOptions = {},
) {
  const [width, height] = engine.size;
  const S0 = compiled.stateAt(t);
  const open = still ? 0 : (compiled.project.scene.shutter / 360 / fps) * S0.shut;
  const steps = open > 0 ? sub : 1;
  const stepTime = open / steps;
  const slices = Math.max(1, Math.round(passes));
  const jitter = slices > 1 ? PASS_JITTER * Math.sqrt(3 / count) : 0;
  engine.prepare(compiled);
  engine.clear();
  const emitters = compiled.emitters.filter(e => emitterLive(e, t));
  const sourceOf = (e: CompiledEmitter, frameState: FrameState) =>
    e.type === 'layer'
      ? gpuTargets[frameState.mix > 0.5 ? frameState.b : frameState.a] || null
      : e.type === 'logo'
        ? gpuTargets[LOGO_EMITTER_SUBJECT] || null
        : null;
  const wholeFor = (e: CompiledEmitter, frameState: FrameState) =>
    e.type === 'layer' && (frameState.mix > 0.5 ? frameState.wholeB : frameState.wholeA);

  function viewAt(time: number, frameState: FrameState): CamMats {
    const cm = camMats(compiled, time, width, height);
    const targetA = gpuTargets[frameState.a];
    const targetB = gpuTargets[frameState.b];
    cm.focus += frameState.fshift;
    if (targetA?.fp || targetB?.fp) {
      const depth = compiled.val('depth', time);
      const blend = smooth(frameState.mix);
      cm.fd = focusDist(cm, targetA, depth) * (1 - blend) + focusDist(cm, targetB, depth) * blend;
    }
    return cm;
  }

  function sampleAt(time: number, slot: number): Sample {
    const frameState = time === t ? S0 : compiled.stateAt(time);
    const targetA = gpuTargets[frameState.a];
    const targetB = gpuTargets[frameState.b];
    const formReady = !!(targetA && targetB);
    if (formReady) {
      const eye = eyeLocal(camMats(compiled, time, width, height));
      engine.evalForm(slot, compiled, frameState, targetA, targetB, count, time, eye);
    }
    const emittersReady = emitters.map(e => {
      const source = sourceOf(e, frameState);
      if ((e.type === 'layer' || e.type === 'logo') && !source) return false;
      return engine.evalEmitter(e, slot, compiled, time, source, wholeFor(e, frameState));
    });
    return { slot, t: time, frameState, formReady, emittersReady };
  }

  function thicknessAt({ a, b, mix }: FrameState, time: number): number {
    const from = gpuTargets[a]?.thicknessShare ?? 0;
    const to = gpuTargets[b]?.thicknessShare ?? 0;
    return (from + (to - from) * mix) * Math.max(0, compiled.val('thick', time));
  }

  function drawStep(newer: Sample, older: Sample, step: number) {
    const formReady = newer.formReady && older.formReady;
    const middle = (newer.t + older.t) / 2;
    const middleView = camMats(compiled, middle, width, height);
    const thickness = thicknessAt(newer.frameState, middle);
    engine.frontDepth(newer.slot, older.slot, compiled, middleView, count, thickness, formReady);
    engine.beginDraw();
    const weight = 1 / (slices * steps);
    for (let slice = 0; slice < slices; slice++) {
      const from = slice / slices;
      const to = (slice + 1) / slices;
      const closes = newer.t - from * stepTime;
      const frameState = compiled.stateAt(closes);
      const view = viewAt(closes, frameState);
      const earlierView = open > 0 ? camMats(compiled, newer.t - to * stepTime, width, height) : view;
      const aperture = frameState.aper * compiled.val('dof', closes) * (1 + frameState.defocus);
      const index = step * slices + slice;
      engine.setSlice(from, to);
      engine.setJitter(jitter, index + 1);
      if (open > 0) engine.setSegment(index, steps * slices);
      else engine.setSegment(0, 1);
      if (formReady)
        engine.drawSet('form', newer.slot, older.slot, compiled, view, earlierView, count, weight, stepTime, aperture);
      emitters.forEach((e, k) => {
        if (newer.emittersReady[k] && older.emittersReady[k])
          engine.drawSet(
            'emitter',
            newer.slot,
            older.slot,
            compiled,
            view,
            earlierView,
            e.pool,
            weight,
            stepTime,
            aperture,
            e,
          );
      });
    }
    engine.endDraw();
  }

  let newer = sampleAt(t, 0);
  for (let step = 0; step < steps; step++) {
    const older = open > 0 ? sampleAt(t - (step + 1) * stepTime, newer.slot ^ 1) : newer;
    drawStep(newer, older, step);
    newer = older;
  }
  const c = camMats(compiled, t, width, height);
  const motion = c.motion;
  const core = [0, 0.1, 0.12];
  const cw = toWorld(motion, core);
  const fade =
    smooth(t / 0.36) *
    (1 - smooth((t - (DUR - 1.5)) / 1.5)) *
    fadeOutGain(compiled.val('fadeStart', t), compiled.val('fadeLen', t), t);
  engine.finish(
    compiled,
    t,
    fade,
    S0.flash,
    project(c.viewProjection, cw),
    S0,
    screenShafts(c, S0.shafts, width / height),
  );
}
