import { BEAT, DUR, barT, tBar, clamp, smooth, easeOut, worldTime, SECTIONS, type SectionKind } from './song.ts';
import { pulseAt } from './pulse.ts';
import { evalKeys, trackFrom, type Lerpable } from './ease.ts';
import { CAMP, LOOKS, VARIANTS, type VariantInfo } from './project.ts';
import type { Clip, Emitter, Project, TransKind } from './types.ts';
import { applyTransition, variationFor, type Variation } from './transitions.ts';
import { bakeColors, compileFallOff, type BakedColors, type CompiledFallOff } from './lifeCurves.ts';
import { AIR_RADIUS, CAMERA_FLOAT, GOLDEN_ANGLE_RADIANS, MPH, TABLE_HZ } from '../constants.ts';

const FLOAT_WEIGHT_TOTAL = CAMERA_FLOAT.weights.reduce((sum, weight) => sum + weight, 0);

function floatWave(time: number, channel: number): number {
  let sum = 0;
  CAMERA_FLOAT.frequenciesHz.forEach((hz, harmonic) => {
    const phase = (channel * CAMERA_FLOAT.frequenciesHz.length + harmonic) * GOLDEN_ANGLE_RADIANS;
    sum += (CAMERA_FLOAT.weights[harmonic] ?? 0) * Math.sin(2 * Math.PI * hz * time + phase);
  });
  return sum / FLOAT_WEIGHT_TOTAL;
}

function addCameraFloat(pose: number[], time: number, amount: number): void {
  const sway = amount * CAMERA_FLOAT.swayRadians * floatWave(time, 0);
  pose[0] += sway;
  pose[6] += sway;
  pose[1] += amount * CAMERA_FLOAT.riseRadians * floatWave(time, 1);
  pose[2] *= 1 + amount * CAMERA_FLOAT.breatheShare * floatWave(time, 2);
  pose[3] += amount * CAMERA_FLOAT.liftUnits * floatWave(time, 3);
  pose[4] += amount * CAMERA_FLOAT.rollRadians * floatWave(time, 4);
}

interface CompiledClip extends Clip {
  t0: number;
  t1: number;
}
export interface TransitionSpan {
  t0: number;
  tb: number;
  t1: number;
  a: string;
  b: string;
  kind: TransKind;
  debris: number;
  clip: string;
  v: Variation;
  intro: boolean;
}
export interface FrameState {
  a: string;
  b: string;
  mix: number;
  stagger: number;
  burst: number;
  turb: number;
  swirl: number;
  lift: number;
  collapse: number;
  glow: number;
  shut: number;
  ring: number;
  ringR: number;
  flash: number;
  bell: number;
  dip: number;
  mode: number;
  local: number;
  ign: number;
  fo: number;
  sw: number[];
  fl: number[];
  seed: number;
  swc: number[];
  lo: number;
  hand: number;
  crest: number;
  wave: number;
  curl: number;
  fz: number;
  depthOrder: number;
  aTurb: number;
  aSwirl: number;
  aLift: number;
  aGlow: number;
  defocus: number;
  fshift: number;
  dustK: number;
  debris: number;
  w: number;
  mono: number;
  tint: number[];
  cv: number;
  aper: number;
  bg: number;
}
export interface CompiledEmitter extends Emitter {
  sig: string;
  t0: number;
  t1: number;
  tBurst: number;
  live: number[];
  table: Float32Array;
  sizeTable: Float32Array;
  colors: BakedColors;
  rateMax: number;
  pool: number;
  maxLife: number;
  stamp: number;
}
export interface Compiled {
  project: Project;
  clips: CompiledClip[];
  clipAt(t: number): CompiledClip;
  stateAt(t: number): FrameState;
  camAt(t: number): number[];
  motionAt(t: number): number[][];
  driftAt(t: number): number[];
  speedAt(t: number): number;
  layerSpeedAt(t: number): number;
  val(path: string, t: number): number;
  transitionSpans: TransitionSpan[];
  mot: Float32Array;
  drift: Float32Array;
  speed: Float32Array;
  layerSpeed: Float32Array;
  airBound: Float32Array;
  airBoundMax(t0: number, t1: number): number;
  speedCurve: Float32Array;
  tableLength: number;
  emitters: CompiledEmitter[];
  fallOff: CompiledFallOff;
  variant: VariantInfo;
  motionSig: string;
  motStamp: number;
  stamp: number;
  windAtVec(t: number): number[];
  worldAt(t: number): number;
}
type NumericEmitterKey = { [K in keyof Emitter]: Emitter[K] extends number ? K : never }[keyof Emitter];

export const emitterLive = (e: CompiledEmitter, t: number) => {
  for (let k = 0; k < e.live.length; k += 2) if (t + 0.1 >= e.live[k] && t - 0.1 <= e.live[k + 1]) return true;
  return false;
};
export const tearShare = (speed: number, grip: number, variancePct: number, maxSharePct: number) => {
  const v = variancePct / 100;
  const lo = grip * (1 - v);
  const hi = grip * (1 + v);
  const share = hi - lo < 1e-6 ? (speed > grip ? 1 : 0) : clamp((speed - lo) / (hi - lo), 0, 1);
  return share * clamp(maxSharePct / 100, 0, 1);
};
export function compile(project: Project, prev: Compiled | null = null): Compiled {
  const clips: CompiledClip[] = project.clips.map(c => ({
    ...c,
    t0: c.start <= tBar(0) + 1e-6 ? 0 : barT(c.start),
    t1: barT(c.end),
  }));
  clips[clips.length - 1].t1 = DUR + 1;
  clips[0].t0 = 0;
  const clipAt = (t: number) => {
    for (const c of clips) if (t < c.t1) return c;
    return clips[clips.length - 1];
  };
  const sc = project.scene;
  const inf = sc.infl / 100;
  const easeLen = sc.ease * BEAT;
  const lead = 0.25 * easeLen;
  const tail = 0.75 * easeLen;

  const val = (path: string, t: number): number => {
    const k = project.anim[path];
    if (k && k.length) return evalKeys(k, tBar(t));
    if (path.startsWith('em:')) return 0;
    return Number(sc[path]);
  };

  const clipTrack = <V extends Lerpable>(f: (c: CompiledClip, k: number) => V) => {
    const keys: [number, V][] = [];
    clips.forEach((c, k) => {
      const a = k === 0 ? 0 : c.t0 + tail;
      const b = k === clips.length - 1 ? DUR + 2 : c.t1 - lead;
      keys.push([a, f(c, k)]);
      if (b > a + 0.05) keys.push([b, f(c, k)]);
    });
    return trackFrom(keys, inf);
  };
  const look = clipTrack(c => LOOKS[c.look].v);
  const aperT = trackFrom(
    SECTIONS.flatMap(([a, b, , kind]): [number, number][] => {
      const t0 = barT(Math.max(a, tBar(0))) + tail;
      const t1 = barT(b) - lead;
      const v0 = kind === 'breakdown' ? 0.012 : 0.006;
      const v1 = kind === 'gap' ? 0.024 : v0;
      return t1 > t0
        ? [
            [t0, v0],
            [t1, v1],
          ]
        : [[t0, v0]];
    }),
    inf,
  );
  const bgT = trackFrom(
    SECTIONS.map(([a, , , kind]): [number, number] => [
      barT(Math.max(a, tBar(0))) + tail,
      kind === 'drop' || kind === 'build' ? 0.28 : 0.2,
    ]),
    inf,
  );

  type Preset = (typeof CAMP)[keyof typeof CAMP];
  const aspect = project.format ? project.format.w / project.format.h : 9 / 16;
  const FLOATING = new Set(['nebula', 'title', 'js', 'eo', 'logo', 'combo']);
  const fillK = clamp((sc.fill ?? 50) / 100, 0, 1);
  const COVER = Math.min(0.9, (0.9 * 0.75) / aspect);
  const framed = new Map<string, Preset>();
  const cover = (base: Preset): Preset => {
    const hh = (p: number[]) => p[1] * Math.tan((p[3] * Math.PI) / 360);
    const top = Math.max(hh(base.s), hh(base.m), hh(base.e));
    if (top <= COVER || fillK <= 0) return base;
    const fit = (p: number[]) => {
      const d = (COVER * Math.pow(hh(p) / top, 0.6)) / Math.tan((p[3] * Math.PI) / 360);
      return [p[0], p[1] + (d - p[1]) * fillK, p[2], p[3], p[4]];
    };
    return { ...base, s: fit(base.s), m: fit(base.m), e: fit(base.e) };
  };
  const pose = (c: CompiledClip): Preset => {
    const base = CAMP[c.camera] || CAMP.float;
    if (FLOATING.has(c.subject)) return base;
    let p = framed.get(c.camera);
    if (!p) framed.set(c.camera, (p = cover(base)));
    return p;
  };
  const cam: number[][] = [];
  let az = -0.9;
  let tLast = 0;
  const key = (t: number, v: number[], c: CompiledClip) => {
    az += pose(c).az * (t - tLast);
    tLast = t;
    cam.push([t, az, v[0], v[1], 0.08, v[4], v[3], v[2]]);
  };
  key(0, pose(clips[0]).s, clips[0]);
  clips.forEach((c, k) => {
    const t1 = Math.min(c.t1, DUR + 1);
    key((c.t0 + t1) / 2, pose(c).m, c);
    if (k < clips.length - 1) {
      const a = pose(c).e;
      const b = pose(clips[k + 1]).s;
      key(
        t1,
        a.map((x, i) => (x + b[i]) / 2),
        c,
      );
    } else key(t1, pose(c).e, c);
  });
  const floatSpeed = Number(sc.floatSpeed) || 1;
  const camAt = (t: number): number[] => {
    const cameraPose = camPathAt(t);
    const amount = val('float', t) / 100;
    if (amount > 0) addCameraFloat(cameraPose, t * floatSpeed, amount);
    cameraPose[2] = Math.max(1.4, cameraPose[2]);
    return cameraPose;
  };
  const camPathAt = (t: number): number[] => {
    const cameraKeys = cam;
    const n = cameraKeys.length;
    if (t <= cameraKeys[0][0]) return cameraKeys[0].slice(1);
    let i = 0;
    while (i < n - 2 && t >= cameraKeys[i + 1][0]) i++;
    const k0 = cameraKeys[i];
    const k1 = cameraKeys[i + 1];
    const km = cameraKeys[Math.max(0, i - 1)];
    const kp = cameraKeys[Math.min(n - 1, i + 2)];
    const h = k1[0] - k0[0];
    const s = clamp((t - k0[0]) / h, 0, 1);
    const s2 = s * s;
    const s3 = s2 * s;
    const out: number[] = [];
    for (let q = 1; q < 8; q++) {
      const m0 = i === 0 ? (k1[q] - k0[q]) / h : (k1[q] - km[q]) / (k1[0] - km[0]);
      const m1 = i + 1 === n - 1 ? (k1[q] - k0[q]) / h : (kp[q] - k0[q]) / (kp[0] - k0[0]);
      out.push(
        (2 * s3 - 3 * s2 + 1) * k0[q] + (s3 - 2 * s2 + s) * h * m0 + (-2 * s3 + 3 * s2) * k1[q] + (s3 - s2) * h * m1,
      );
    }
    return out;
  };

  const transitionSpans: TransitionSpan[] = [];
  clips.forEach((c, k) => {
    const kind = c.trans.kind;
    const from = k === 0 ? 'nebula' : clips[k - 1].subject;
    if (k === 0 && (kind === 'none' || c.subject === 'nebula')) return;
    if (k > 0 && from === c.subject && kind === 'none') return;
    const tb = k === 0 ? barT(0) : c.t0;
    const len = Math.max(0.25, c.trans.beats) * BEAT;
    const pre = c.trans.lead * BEAT;
    transitionSpans.push({
      t0: tb - pre,
      tb,
      t1: tb + len,
      a: from,
      b: c.subject,
      kind,
      debris: c.trans.debris ?? sc.debris,
      clip: c.id,
      intro: k === 0,
      v: variationFor(c.id, transitionSpans.length),
    });
  });
  for (let i = 0; i < transitionSpans.length - 1; i++)
    transitionSpans[i].t1 = Math.max(
      transitionSpans[i].tb + 0.1,
      Math.min(transitionSpans[i].t1, transitionSpans[i + 1].t0 - 0.02),
    );
  const ramp = (span: { t0: number; t1: number }, t: number, f: (p: number) => number) => {
    if (t < span.t0) return 0;
    if (t <= span.t1) return f((t - span.t0) / (span.t1 - span.t0));
    return f(1) * Math.exp(-(t - span.t1) / (1.2 * BEAT));
  };
  const flowK = (sc.flow ?? 100) / 100;
  const spansOf = (kind: SectionKind) =>
    SECTIONS.filter(s => s[3] === kind).map(([a, b]) => ({ t0: barT(a), t1: barT(b) }));
  const buildSpans = spansOf('build');
  const gapSpans = spansOf('gap');
  const rampAll = (spans: { t0: number; t1: number }[], t: number, f: (p: number) => number) =>
    spans.reduce((sum, span) => sum + ramp(span, t, f), 0);

  const applyPulse = (frameState: FrameState, t: number) => {
    const k = clamp(val('pulse', t) / 100, 0, 1) || 0;
    if (!k) return;
    const p = pulseAt(t);
    frameState.aTurb += k * (0.06 * p.beat + 0.18 * p.swell + 0.25 * p.hit);
    frameState.aLift += k * 0.05 * p.swell;
    frameState.aGlow += k * (0.05 * p.beat + 0.12 * p.swell + 0.35 * p.hit);
    const dt = p.sinceDrop;
    if (dt < 3 * BEAT) {
      const drop = Math.min(1, 2 * k);
      frameState.flash = Math.max(frameState.flash, 0.6 * drop * Math.exp(-dt * 5.5));
      if (frameState.ring < 0.01) {
        frameState.ring = drop * Math.exp(-dt * 1.6) * (1 - smooth(dt / (3 * BEAT)));
        frameState.ringR = 0.25 + 4.2 * easeOut(dt / (2 * BEAT));
      }
    }
  };

  function stateAt(t: number): FrameState {
    const c = clipAt(t);
    const frameState: FrameState = {
      a: c.subject,
      b: c.subject,
      mix: 0,
      stagger: 0.45,
      burst: 0,
      turb: 0,
      aTurb: 0.02,
      aSwirl: 0,
      aLift: 0,
      aGlow: 0,
      swirl: 0,
      lift: 0,
      collapse: 0,
      glow: 0,
      shut: 1,
      ring: 0,
      ringR: 0,
      flash: 0,
      bell: 0,
      dip: 0,
      mode: 0,
      local: 0,
      ign: 0,
      fo: 0,
      sw: [0, 0, 0, 0],
      fl: [0, 0, 0, 0],
      seed: 0,
      swc: [0, 0],
      lo: 0.28,
      hand: 0.14,
      crest: 0,
      wave: 0,
      curl: 1,
      fz: 0,
      depthOrder: 0,
      defocus: 0,
      fshift: 0,
      dustK: 1,
      debris: sc.debris,
      w: worldTime(t),
      mono: 0,
      tint: [1, 1, 1],
      cv: 0,
      aper: 0,
      bg: 0,
    };
    const r = transitionSpans.find(x => t >= x.t0 && t < x.t1) || null;
    if (
      !r &&
      transitionSpans.length &&
      transitionSpans[0].a === 'nebula' &&
      clips[0].subject !== 'nebula' &&
      t < transitionSpans[0].t0
    ) {
      frameState.a = frameState.b = 'nebula';
      if (transitionSpans[0].intro) frameState.dustK = 0.25;
    }
    if (r) {
      frameState.a = r.a;
      frameState.b = r.b;
      frameState.debris = r.debris;
      const s = clamp((t - r.tb) / (r.t1 - r.tb), 0, 1);
      const bell = Math.sin(Math.PI * s);
      frameState.bell = t < r.tb ? 0 : bell;
      applyTransition(frameState, r, { t, s, bell, flowK });
    }
    frameState.aSwirl += rampAll(buildSpans, t, p => 0.6 * p * p * p);
    frameState.aTurb += rampAll(buildSpans, t, p => 0.2 * p * p);
    frameState.aGlow += rampAll(buildSpans, t, p => 0.3 * p * p * p);
    frameState.aTurb += rampAll(gapSpans, t, g => 0.12 * g * g);
    frameState.aLift += rampAll(gapSpans, t, g => 0.06 * g * g);
    applyPulse(frameState, t);
    const lookValues = look(t);
    frameState.mono = lookValues[0];
    frameState.tint = [lookValues[1], lookValues[2], lookValues[3]];
    frameState.cv = lookValues[4];
    frameState.aper = aperT(t);
    frameState.bg = bgT(t);
    return frameState;
  }

  const d2r = Math.PI / 180;
  const motionInto = (t: number, o: Float64Array) => {
    const c = camAt(t);
    const ry = (sc.faceCam ? c[0] - c[6] : 0) + val('motion.rotY', t) * d2r;
    const rx = val('motion.rotX', t) * d2r;
    const rz = val('motion.rotZ', t) * d2r;
    const s = val('motion.scale', t) / 100;
    const cy = Math.cos(ry);
    const sy = Math.sin(ry);
    const cx = Math.cos(rx);
    const sx = Math.sin(rx);
    const cz = Math.cos(rz);
    const sz = Math.sin(rz);
    o[0] = (cy * cz + sy * sx * sz) * s;
    o[1] = (-cy * sz + sy * sx * cz) * s;
    o[2] = sy * cx * s;
    o[3] = val('motion.posX', t);
    o[4] = cx * sz * s;
    o[5] = cx * cz * s;
    o[6] = -sx * s;
    o[7] = val('motion.posY', t);
    o[8] = (-sy * cz + cy * sx * sz) * s;
    o[9] = (sy * sz + cy * sx * cz) * s;
    o[10] = cy * cx * s;
    o[11] = val('motion.posZ', t);
    return o;
  };
  const motionAt = (t: number) => {
    const o = motionInto(t, new Float64Array(12));
    return [
      [o[0], o[1], o[2], o[3]],
      [o[4], o[5], o[6], o[7]],
      [o[8], o[9], o[10], o[11]],
    ];
  };
  const wA = sc.windDir * d2r;
  const wE = sc.windElev * d2r;
  const wdx = Math.sin(wA) * Math.cos(wE);
  const wdy = Math.sin(wE);
  const wdz = Math.cos(wA) * Math.cos(wE);
  const windVec = (t: number) => {
    const w = val('wind', t) / MPH;
    return [w * wdx, w * wdy, w * wdz, w];
  };
  const tableLength = Math.ceil(DUR * TABLE_HZ) + 3;
  const MOTION_INPUTS = [
    'motion.rotY',
    'motion.rotX',
    'motion.rotZ',
    'motion.posX',
    'motion.posY',
    'motion.posZ',
    'motion.scale',
    'wind',
  ];
  const motionSig = JSON.stringify([
    project.clips.map(c => [c.start, c.end, c.camera]),
    sc.fill,
    aspect,
    sc.faceCam,
    sc.windDir,
    sc.windElev,
    MOTION_INPUTS.map(k => [project.anim[k] || null, sc[k]]),
  ]);
  let mot: Float32Array;
  let drift: Float32Array;
  let speed: Float32Array;
  let layerSpeed: Float32Array;
  let airBound: Float32Array;
  let motStamp: number;
  if (prev && prev.motionSig === motionSig) ({ mot, drift, speed, layerSpeed, airBound, motStamp } = prev);
  else {
    mot = new Float32Array(tableLength * 16);
    drift = new Float32Array(tableLength * 3);
    speed = new Float32Array(tableLength);
    layerSpeed = new Float32Array(tableLength);
    airBound = new Float32Array(tableLength);
    motStamp = Math.random();
    const rigPoints = [0.75, 1, 0, -0.75, 1, 0, 0.75, -1, 0, -0.75, -1, 0, 0, 1, 0.3, 1.3, 0, 0, -1.3, 0, 0];
    let motionMatrix = new Float64Array(12);
    let previousMotionMatrix = new Float64Array(12);
    let dx = 0;
    let dy = 0;
    let dz = 0;
    for (let n = 0; n < tableLength; n++) {
      const t = n / TABLE_HZ;
      motionInto(t, motionMatrix);
      const w = val('wind', t) / MPH;
      const wx = w * wdx;
      const wy = w * wdy;
      const wz = w * wdz;
      const wt = worldTime(t);
      for (let r = 0; r < 3; r++) {
        const o = 4 * (r * tableLength + n);
        mot[o] = motionMatrix[4 * r];
        mot[o + 1] = motionMatrix[4 * r + 1];
        mot[o + 2] = motionMatrix[4 * r + 2];
        mot[o + 3] = motionMatrix[4 * r + 3];
      }
      const o3 = 4 * (3 * tableLength + n);
      mot[o3] = wx;
      mot[o3 + 1] = wy;
      mot[o3 + 2] = wz;
      mot[o3 + 3] = wt;
      drift[3 * n] = dx;
      drift[3 * n + 1] = dy;
      drift[3 * n + 2] = dz;
      const dw = worldTime(t + 1 / TABLE_HZ) - wt;
      dx += wx * 0.5 * dw;
      dy += wy * 0.5 * dw;
      dz += wz * 0.5 * dw;
      if (n > 0) {
        let mx = 0;
        let lx = 0;
        for (let q = 0; q < rigPoints.length; q += 3) {
          const px = rigPoints[q];
          const py = rigPoints[q + 1];
          const pz = rigPoints[q + 2];
          const ux =
            ((motionMatrix[0] - previousMotionMatrix[0]) * px +
              (motionMatrix[1] - previousMotionMatrix[1]) * py +
              (motionMatrix[2] - previousMotionMatrix[2]) * pz +
              motionMatrix[3] -
              previousMotionMatrix[3]) *
            TABLE_HZ;
          const uy =
            ((motionMatrix[4] - previousMotionMatrix[4]) * px +
              (motionMatrix[5] - previousMotionMatrix[5]) * py +
              (motionMatrix[6] - previousMotionMatrix[6]) * pz +
              motionMatrix[7] -
              previousMotionMatrix[7]) *
            TABLE_HZ;
          const uz =
            ((motionMatrix[8] - previousMotionMatrix[8]) * px +
              (motionMatrix[9] - previousMotionMatrix[9]) * py +
              (motionMatrix[10] - previousMotionMatrix[10]) * pz +
              motionMatrix[11] -
              previousMotionMatrix[11]) *
            TABLE_HZ;
          const vx = ux - wx;
          const vy = uy - wy;
          const vz = uz - wz;
          const sp = Math.sqrt(vx * vx + vy * vy + vz * vz);
          const ls = Math.sqrt(ux * ux + uy * uy + uz * uz);
          if (sp > mx) mx = sp;
          if (ls > lx) lx = ls;
        }
        speed[n] = mx * MPH;
        layerSpeed[n] = lx * MPH;
        let fro = 0;
        for (const k of [0, 1, 2, 4, 5, 6, 8, 9, 10]) fro += (motionMatrix[k] - previousMotionMatrix[k]) ** 2;
        const dT = Math.hypot(
          motionMatrix[3] - previousMotionMatrix[3],
          motionMatrix[7] - previousMotionMatrix[7],
          motionMatrix[11] - previousMotionMatrix[11],
        );
        airBound[n] = ((Math.sqrt(fro) * AIR_RADIUS + dT) * TABLE_HZ + Math.abs(w)) * MPH;
      }
      const swap = previousMotionMatrix;
      previousMotionMatrix = motionMatrix;
      motionMatrix = swap;
    }
    speed[0] = speed[1] || 0;
    layerSpeed[0] = layerSpeed[1] || 0;
    airBound[0] = airBound[1] || 0;
  }
  const airBoundMax = (t0: number, t1: number) => {
    const a = Math.max(0, Math.floor(t0 * TABLE_HZ) - 1);
    const b = Math.min(tableLength - 1, Math.ceil(t1 * TABLE_HZ) + 1);
    let m = 0;
    for (let n = a; n <= b; n++) if (airBound[n] > m) m = airBound[n];
    return m;
  };
  const driftAt = (t: number) => {
    const f = clamp(t * TABLE_HZ, 0, tableLength - 1.001);
    const n = Math.floor(f);
    const u = f - n;
    const o = 3 * n;
    return [
      drift[o] * (1 - u) + drift[o + 3] * u,
      drift[o + 1] * (1 - u) + drift[o + 4] * u,
      drift[o + 2] * (1 - u) + drift[o + 5] * u,
    ];
  };
  const speedAt = (t: number) => speed[Math.floor(clamp(t * TABLE_HZ, 0, tableLength - 1.001))];
  const layerSpeedAt = (t: number) => layerSpeed[Math.floor(clamp(t * TABLE_HZ, 0, tableLength - 1.001))];

  const prevEm = new Map<string, CompiledEmitter>(prev ? prev.emitters.map(e => [e.id, e]) : []);
  const emitters = project.emitters
    .filter(e => e.enabled !== false)
    .slice(0, 6)
    .map((e): CompiledEmitter => {
      const animSig = Object.keys(project.anim)
        .filter(k => k.startsWith(`em:${e.id}.`))
        .sort()
        .map(k => [k, project.anim[k]]);
      const bySpeed = e.trigger === 'speed';
      const sig = JSON.stringify([e, animSig, bySpeed ? motStamp : 0]);
      const old = prevEm.get(e.id);
      if (old && old.sig === sig) return old;
      const gate = (n: number) => {
        if (!bySpeed) return 1;
        const ls = layerSpeed[n];
        if (e.trigRamp <= 0) return ls >= e.trigMph ? 1 : 0;
        const u = clamp((ls - e.trigMph) / e.trigRamp, 0, 1);
        return u * u * (3 - 2 * u);
      };
      const v = (k: NumericEmitterKey) => {
        const keys = project.anim[`em:${e.id}.${k}`];
        return (t: number) => (keys && keys.length ? evalKeys(keys, tBar(t)) : e[k]);
      };
      const posX = v('posX');
      const posY = v('posY');
      const posZ = v('posZ');
      const rate = v('rate');
      const vel = v('vel');
      const opacity = v('opacity');
      const glow = v('glow');
      const table = new Float32Array(tableLength * 2 * 4);
      let rateMax = 1;
      for (let n = 0; n < tableLength; n++) {
        const t = n / TABLE_HZ;
        const r = Math.max(0, rate(t));
        const a = 4 * n;
        const b = 4 * (tableLength + n);
        if (r > rateMax) rateMax = r;
        table[a] = posX(t);
        table[a + 1] = posY(t);
        table[a + 2] = posZ(t);
        table[a + 3] = r * gate(n);
        table[b] = vel(t);
        table[b + 1] = opacity(t) / 100;
        table[b + 2] = glow(t);
      }
      const maxLife = e.life * (1 + e.lifeVar / 100);
      let pool = e.mode === 'explode' ? e.burst : Math.ceil(rateMax * maxLife * 1.05);
      pool = clamp(Math.ceil(pool / 1024) * 1024, 1024, 262144);
      const t0 = barT(e.start);
      const t1 = barT(e.end);
      let tBurst = barT(e.burstAt);
      if (bySpeed) {
        tBurst = -1e9;
        for (let n = Math.max(1, Math.ceil(t0 * TABLE_HZ)); n < tableLength && n / TABLE_HZ <= t1; n++)
          if (layerSpeed[n] >= e.trigMph) {
            tBurst = n / TABLE_HZ;
            break;
          }
      }
      const live: number[] = [];
      if (e.mode === 'explode') {
        if (tBurst > -1e8) live.push(tBurst, tBurst + 0.05 + maxLife);
      } else
        for (
          let n = Math.max(0, Math.floor(t0 * TABLE_HZ));
          n < tableLength && n / TABLE_HZ <= t1 + 1 / TABLE_HZ;
          n++
        ) {
          if (!(table[4 * n + 3] > 0)) continue;
          const a = Math.max(t0, (n - 1) / TABLE_HZ);
          const b = Math.min(t1, (n + 1) / TABLE_HZ) + maxLife;
          if (live.length && a <= live[live.length - 1] + 0.25)
            live[live.length - 1] = Math.max(live[live.length - 1], b);
          else live.push(a, b);
        }
      return {
        ...e,
        sig,
        t0,
        t1,
        tBurst,
        live,
        table,
        sizeTable: Float32Array.from(e.sizeCurve),
        colors: bakeColors(e.colorStops),
        rateMax: e.mode === 'explode' ? 1 : pool / maxLife,
        pool,
        maxLife,
        stamp: Math.random(),
      };
    });

  return {
    project,
    clips,
    clipAt,
    stateAt,
    camAt,
    motionAt,
    driftAt,
    speedAt,
    layerSpeedAt,
    val,
    transitionSpans,
    mot,
    drift,
    speed,
    layerSpeed,
    airBound,
    airBoundMax,
    tableLength,
    emitters,
    fallOff: compileFallOff(project.fallOff),
    speedCurve: speed,
    variant: VARIANTS[project.variant],
    motionSig,
    motStamp,
    stamp: motStamp,
    windAtVec: windVec,
    worldAt: worldTime,
  };
}
