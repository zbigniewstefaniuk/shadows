import { BEAT, DUR, barT, tBar, clamp, lerp, smooth, easeOut, worldTime, SECTIONS, type SectionKind } from './song.ts';
import { pulseAt } from './pulse.ts';
import { evalKeys, trackFrom, type Lerpable } from './ease.ts';
import { LOOKS } from './project.ts';
import { FULL_TURN, TURNING_PATHS } from './arrange.ts';
import { shownClips, type ShownClip } from './layers.ts';
import { clipPath } from './param-path.ts';
import type { Clip, Project, Rgb, TransKind, Vec3 } from './types.ts';
import { applyTransition, variationFor, type Variation } from './transitions.ts';
import { compileEmitters, type CompiledEmitter } from './compile-emitters.ts';
import { compileFallOff, type CompiledFallOff } from './life-curves.ts';
import { buildCameraPath, buildTargetFlight, type CameraPose } from './camera.ts';
import { buildMotionTable } from './motion-table.ts';
import { BACKGROUND_LEVEL, DOF_APERTURE, EMITTER_TIME_LIMIT, SWAP_SEARCH_STEPS, TABLE_HZ } from '../constants.ts';

let lastStamp = 0;
const nextStamp = (): number => ++lastStamp;

export interface CompiledClip extends ShownClip {
  t0: number;
  t1: number;
}
export interface TransitionSpan {
  t0: number;
  tb: number;
  t1: number;
  a: string;
  b: string;
  wholeA: boolean;
  wholeB: boolean;
  kind: TransKind;
  debris: number;
  clip: string;
  v: Variation;
  intro: boolean;
  accent: boolean;
}
export interface Shaft {
  from: Vec3;
  to: Vec3;
  widthFrom: number;
  widthTo: number;
  power: number;
  billow: number;
}
export interface FrameState {
  a: string;
  b: string;
  wholeA: boolean;
  wholeB: boolean;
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
  fx: number;
  fxP: number[];
  fxAccent: number;
  ownColour: [leaving: number, arriving: number];
  shafts: Shaft[];
  rays: number;
  veil: number;
  leak: number[];
  flow: number[];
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
interface LayerSpan {
  from: number;
  to: number;
  subject: string;
  whole: boolean;
}
export interface Compiled {
  project: Project;
  clips: CompiledClip[];
  clipAt(t: number): CompiledClip;
  stateAt(t: number): FrameState;
  camAt(t: number): CameraPose;
  motionAt(t: number): number[][];
  speedAt(t: number): number;
  layerSpeedAt(t: number): number;
  cameraSpeedAt(t: number): number;
  val(path: string, t: number): number;
  transitionSpans: TransitionSpan[];
  mot: Float32Array;
  speed: Float32Array;
  layerSpeed: Float32Array;
  cameraSpeed: Float32Array;
  airBound: Float32Array;
  airBoundMax(t0: number, t1: number): number;
  speedCurve: Float32Array;
  tableLength: number;
  emitters: CompiledEmitter[];
  layerSpans: LayerSpan[];
  fallOff: CompiledFallOff;
  accent: Rgb;
  motionSig: string;
  motStamp: number;
  worldAt(t: number): number;
}
export const tearShare = (speed: number, grip: number, variancePct: number, maxSharePct: number) => {
  const v = variancePct / 100;
  const lo = grip * (1 - v);
  const hi = grip * (1 + v);
  const share = hi - lo < 1e-6 ? (speed > grip ? 1 : 0) : clamp((speed - lo) / (hi - lo), 0, 1);
  return share * clamp(maxSharePct / 100, 0, 1);
};
function swapMoment(span: TransitionSpan, mixAt: (t: number) => number): number {
  let before = span.t0;
  let after = span.t1;
  for (let step = 0; step < SWAP_SEARCH_STEPS; step++) {
    const middle = (before + after) / 2;
    if (mixAt(middle) > 0.5) after = middle;
    else before = middle;
  }
  return after;
}
function layerSpansOf(first: Clip, spans: TransitionSpan[], mixAt: (t: number) => number): LayerSpan[] {
  const opening = spans[0]?.intro ? 'nebula' : first.subject;
  const swaps = spans.map(span => swapMoment(span, mixAt));
  return [
    { from: -EMITTER_TIME_LIMIT, subject: opening, whole: first.wholePicture === true },
    ...spans.map((span, index) => ({ from: swaps[index], subject: span.b, whole: span.wholeB })),
  ].map((span, index) => ({ ...span, to: swaps[index] ?? EMITTER_TIME_LIMIT }));
}
export function compile(project: Project, prev: Compiled | null = null): Compiled {
  const clips: CompiledClip[] = shownClips(project).map(c => ({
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
  const keyedTrack = (path: string): ((t: number) => number) | null => {
    const keys = project.anim[path];
    return keys?.length ? t => evalKeys(keys, tBar(t)) : null;
  };
  const steadyTrack = (value: number) => () => value;
  const filmTrack = (path: string) => keyedTrack(path) ?? steadyTrack(path.startsWith('em:') ? 0 : Number(sc[path]));
  const ownTrack = ({ sourceId, ownValues }: CompiledClip, path: string) => {
    const own = ownValues?.[path];
    return keyedTrack(clipPath(sourceId, path)) ?? (own === undefined ? null : steadyTrack(own));
  };
  const placeAt = clipTrack((_clip, index) => index);
  const settingTrack = (path: string): ((t: number) => number) => {
    const film = filmTrack(path);
    const own = clips.map(clip => ownTrack(clip, path));
    if (own.every(each => each === null)) return film;
    const turned = clips.map(() => 0);
    const valueIn = (index: number, t: number) => (own[index] ?? film)(t) + turned[index];
    if (TURNING_PATHS.has(path))
      clips.slice(1).forEach(({ t0 }, index) => {
        turned[index + 1] = FULL_TURN * Math.round((valueIn(index, t0) - valueIn(index + 1, t0)) / FULL_TURN);
      });
    return t => {
      const place = placeAt(t);
      const leaving = Math.floor(place);
      const arrived = place - leaving;
      return arrived > 0 ? lerp(valueIn(leaving, t), valueIn(leaving + 1, t), arrived) : valueIn(leaving, t);
    };
  };
  const tracks = new Map<string, (t: number) => number>();
  const track = (path: string) => {
    const known = tracks.get(path);
    if (known) return known;
    const made = settingTrack(path);
    tracks.set(path, made);
    return made;
  };
  const val = (path: string, t: number): number => track(path)(t);
  const ownInputs = (path: string) =>
    clips.flatMap(({ start, end, sourceId, ownValues }) => {
      const input = project.anim[clipPath(sourceId, path)] ?? ownValues?.[path];
      return input === undefined ? [] : [[start, end, input]];
    });

  const look = clipTrack(c => LOOKS[c.look].v);
  const aperT = trackFrom(
    SECTIONS.flatMap(([a, b, , kind]): [number, number][] => {
      const t0 = barT(Math.max(a, tBar(0))) + tail;
      const t1 = barT(b) - lead;
      const v0 = kind === 'breakdown' ? DOF_APERTURE.breakdown : DOF_APERTURE.calm;
      const v1 = kind === 'gap' ? DOF_APERTURE.gap : v0;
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
      kind === 'drop' || kind === 'build' ? BACKGROUND_LEVEL.loud : BACKGROUND_LEVEL.calm,
    ]),
    inf,
  );

  const aspect = project.format ? project.format.w / project.format.h : 9 / 16;
  const cameraSettings = {
    aspect,
    fillPercent: sc.fill ?? 50,
    floatAmount: track('float'),
    floatSpeed: sc.floatSpeed || 1,
  };
  const flight =
    sc.camMode === 'targets'
      ? buildTargetFlight(clips, {
          ...cameraSettings,
          layout: sc.targetLayout,
          spacing: sc.targetSpacing,
          flySeconds: sc.flyBeats * BEAT,
          pull: sc.flyPull,
          bank: sc.flyBank,
        })
      : null;
  const camAt = flight ? flight.camAt : buildCameraPath(clips, cameraSettings);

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
      wholeA: k > 0 && clips[k - 1].wholePicture === true,
      wholeB: c.wholePicture === true,
      kind,
      debris: c.trans.debris ?? sc.debris,
      clip: c.id,
      intro: k === 0,
      accent: c.trans.accent,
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
      wholeA: c.wholePicture === true,
      wholeB: c.wholePicture === true,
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
      fx: 0,
      fxP: [0, 0, 0, 0, 0, 0, 0, 0],
      fxAccent: 0,
      ownColour: [0, 0],
      shafts: [],
      rays: 0,
      veil: 0,
      leak: [0, 0, 0, 0],
      flow: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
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
      frameState.wholeA = r.wholeA;
      frameState.wholeB = r.wholeB;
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
  const rotY = track('motion.rotY');
  const rotX = track('motion.rotX');
  const rotZ = track('motion.rotZ');
  const scale = track('motion.scale');
  const posX = track('motion.posX');
  const posY = track('motion.posY');
  const posZ = track('motion.posZ');
  const motionInto = (t: number, camera: CameraPose, o: Float64Array) => {
    const place = flight?.placeAt(t);
    const facing = place ? place.turn * d2r : sc.faceCam ? camera.azimuth - camera.turn : 0;
    const ry = facing + rotY(t) * d2r;
    const rx = rotX(t) * d2r;
    const rz = rotZ(t) * d2r;
    const s = scale(t) / 100;
    const cy = Math.cos(ry);
    const sy = Math.sin(ry);
    const cx = Math.cos(rx);
    const sx = Math.sin(rx);
    const cz = Math.cos(rz);
    const sz = Math.sin(rz);
    o[0] = (cy * cz + sy * sx * sz) * s;
    o[1] = (-cy * sz + sy * sx * cz) * s;
    o[2] = sy * cx * s;
    o[3] = posX(t) + (place?.x ?? 0);
    o[4] = cx * sz * s;
    o[5] = cx * cz * s;
    o[6] = -sx * s;
    o[7] = posY(t) + (place?.y ?? 0);
    o[8] = (-sy * cz + cy * sx * sz) * s;
    o[9] = (sy * sz + cy * sx * cz) * s;
    o[10] = cy * cx * s;
    o[11] = posZ(t) + (place?.z ?? 0);
  };
  const motionAt = (t: number) => {
    const o = new Float64Array(12);
    motionInto(t, camAt(t), o);
    return [
      [o[0], o[1], o[2], o[3]],
      [o[4], o[5], o[6], o[7]],
      [o[8], o[9], o[10], o[11]],
    ];
  };
  const wA = sc.windDir * d2r;
  const wE = sc.windElev * d2r;
  const windDirection: Vec3 = [Math.sin(wA) * Math.cos(wE), Math.sin(wE), Math.cos(wA) * Math.cos(wE)];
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
    clips.map(c => [
      c.start,
      c.end,
      c.camera,
      c.subject,
      c.trans.kind,
      c.trans.beats,
      c.trans.lead,
      c.place,
      c.targets,
    ]),
    [sc.camMode, sc.targetLayout, sc.targetSpacing, sc.flyBeats, sc.flyPull, sc.flyBank],
    sc.fill,
    aspect,
    sc.faceCam,
    sc.windDir,
    sc.windElev,
    MOTION_INPUTS.map(k => [project.anim[k] || null, sc[k], ownInputs(k)]),
    [project.anim.float || null, sc.float, sc.floatSpeed, ownInputs('float')],
  ]);
  const isSameMotion = prev?.motionSig === motionSig;
  const { mot, speed, layerSpeed, cameraSpeed, airBound } = isSameMotion
    ? prev
    : buildMotionTable({ tableLength, camAt, motionInto, windAt: track('wind'), windDirection });
  const motStamp = isSameMotion ? prev.motStamp : nextStamp();
  const airBoundMax = (t0: number, t1: number) => {
    const a = Math.max(0, Math.floor(t0 * TABLE_HZ) - 1);
    const b = Math.min(tableLength - 1, Math.ceil(t1 * TABLE_HZ) + 1);
    let m = 0;
    for (let n = a; n <= b; n++) if (airBound[n] > m) m = airBound[n];
    return m;
  };
  const sampleTable = (table: Float32Array, t: number): number => {
    const position = clamp(t * TABLE_HZ, 0, tableLength - 1);
    const index = Math.min(Math.floor(position), tableLength - 2);
    const fraction = position - index;
    return table[index] * (1 - fraction) + table[index + 1] * fraction;
  };
  const speedAt = (t: number) => sampleTable(speed, t);
  const layerSpeedAt = (t: number) => sampleTable(layerSpeed, t);
  const cameraSpeedAt = (t: number) => sampleTable(cameraSpeed, t);
  const emitters = compileEmitters({
    project,
    previous: prev?.emitters ?? [],
    tableLength,
    layerSpeed,
    cameraSpeed,
    motionStamp: motStamp,
    nextStamp,
    depthAt: track('depth'),
    depthInputs: [sc.depth, project.anim.depth, ownInputs('depth')],
  });

  return {
    project,
    clips,
    clipAt,
    stateAt,
    camAt,
    motionAt,
    speedAt,
    layerSpeedAt,
    cameraSpeedAt,
    val,
    transitionSpans,
    mot,
    speed,
    layerSpeed,
    cameraSpeed,
    airBound,
    airBoundMax,
    tableLength,
    emitters,
    layerSpans: layerSpansOf(clips[0], transitionSpans, t => stateAt(t).mix),
    fallOff: compileFallOff(project.fallOff),
    speedCurve: speed,
    accent: project.meta.accent.rgb,
    motionSig,
    motStamp,
    worldAt: worldTime,
  };
}
