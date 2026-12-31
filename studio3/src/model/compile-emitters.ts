import {
  EMITTER_BURST_SPREAD_S,
  EMITTER_FLIGHT,
  EMITTER_MIN_LIFE,
  EMITTER_POOL_MAX,
  EMITTER_PULSE_DECAY,
  EMITTER_TABLE_ROWS,
  EMITTER_TRAIL_SAMPLES,
  MPH,
  TABLE_HZ,
} from '../constants.ts';
import { evalKeys } from './ease.ts';
import { bakeLife, bakeStops, type BakedLife } from './life-curves.ts';
import { BEAT, barT, clamp, tBar } from './song.ts';
import type { Emitter, Project } from './types.ts';

type NumericEmitterKey = { [K in keyof Emitter]: Emitter[K] extends number ? K : never }[keyof Emitter];

interface TableLane {
  key: NumericEmitterKey;
  scale: number;
}

const lane = (key: NumericEmitterKey, scale = 1): TableLane => ({ key, scale });

const TABLE_LANES: readonly (TableLane | null)[] = [
  lane('posX'),
  lane('posY'),
  lane('posZ'),
  null,
  lane('vel'),
  lane('opacity', 0.01),
  lane('glow'),
  lane('psize'),
  lane('rotX'),
  lane('rotY'),
  lane('rotZ'),
  lane('spread', 0.01),
  lane('sizeX'),
  lane('sizeY'),
  lane('sizeZ'),
  lane('turb'),
  lane('pull'),
  lane('spin'),
  lane('gravity'),
  lane('reach'),
  lane('fieldX'),
  lane('fieldY'),
  lane('fieldZ'),
  null,
];
const RATE_CELL = 3;
const PULL_CELL = 16;
const SPIN_CELL = 17;
const DEPTH_CELL = 23;

interface LiveSpan {
  from: number;
  to: number;
}

export interface CompiledEmitter extends Emitter {
  sig: string;
  t0: number;
  t1: number;
  bornFrom: number;
  tBurst: number;
  burstSeconds: number;
  burstGroups: number;
  live: LiveSpan[];
  table: Float32Array;
  rates: Float32Array;
  followSpeed: Float32Array | null;
  curves: BakedLife;
  childColors: Float32Array;
  hasField: boolean;
  rateMax: number;
  wantedSlots: number;
  slots: number;
  samples: number;
  children: number;
  cycle: number;
  maxLife: number;
  span: number;
  step: number;
  stamp: number;
}

interface EmitterSources {
  project: Project;
  previous: readonly CompiledEmitter[];
  tableLength: number;
  layerSpeed: Float32Array;
  cameraSpeed: Float32Array;
  motionStamp: number;
  nextStamp: () => number;
  depthAt: (t: number) => number;
  depthInputs: readonly unknown[];
}

export const isOnPicture = ({ type }: Pick<Emitter, 'type'>) => type === 'layer' || type === 'picture';

export const emitterLive = (emitter: CompiledEmitter, t: number) =>
  emitter.live.some(({ from, to }) => t >= from && t <= to);

const speedShare = (speed: number, startMph: number, fullMph: number) => {
  if (fullMph <= startMph) return speed >= startMph ? 1 : 0;
  const share = clamp((speed - startMph) / (fullMph - startMph), 0, 1);
  return share * share * (3 - 2 * share);
};

export const followShare = (speed: number, emitter: Emitter) => {
  const rest = emitter.mode === 'explode' ? 0 : emitter.rateRest / 100;
  return rest + (1 - rest) * speedShare(speed, emitter.rateStartMph, emitter.rateFullMph);
};

const followsLayer = (emitter: Emitter) =>
  emitter.rateSource === 'layer' || (emitter.rateSource === 'path' && isOnPicture(emitter));

const beatShare = (t: number, everyBeats: number, amount: number) => {
  if (amount <= 0) return 1;
  const beats = (t - barT(0)) / (BEAT * everyBeats);
  const phase = beats - Math.floor(beats + 1e-6);
  return 1 - amount + amount * Math.exp(-Math.max(0, phase) / EMITTER_PULSE_DECAY);
};

function fillTable(emitter: Emitter, { project, tableLength, depthAt }: EmitterSources): Float32Array {
  const table = new Float32Array(tableLength * EMITTER_TABLE_ROWS * 4);
  const fill = (cell: number, path: string, steady: number, scale: number) => {
    const keys = project.anim[path];
    const start = Math.floor(cell / 4) * tableLength * 4 + (cell % 4);
    const isKeyed = keys !== undefined && keys.length > 0;
    for (let n = 0; n < tableLength; n++)
      table[start + 4 * n] = (isKeyed ? evalKeys(keys, tBar(n / TABLE_HZ)) : steady) * scale;
  };
  TABLE_LANES.forEach((entry, cell) => {
    if (entry) fill(cell, `em:${emitter.id}.${entry.key}`, emitter[entry.key], entry.scale);
  });
  fill(RATE_CELL, `em:${emitter.id}.rate`, emitter.rate, 1);
  const depthStart = Math.floor(DEPTH_CELL / 4) * tableLength * 4 + (DEPTH_CELL % 4);
  for (let n = 0; n < tableLength; n++) table[depthStart + 4 * n] = depthAt(n / TABLE_HZ);
  return table;
}

function pathSpeedOf(table: Float32Array, tableLength: number): Float32Array {
  const pathSpeed = new Float32Array(tableLength);
  for (let n = 1; n < tableLength; n++) {
    const now = 4 * n;
    const before = now - 4;
    pathSpeed[n] =
      Math.hypot(table[now] - table[before], table[now + 1] - table[before + 1], table[now + 2] - table[before + 2]) *
      TABLE_HZ *
      MPH;
  }
  pathSpeed[0] = pathSpeed[1] || 0;
  return pathSpeed;
}

function burstMoment(emitter: Emitter, followSpeed: Float32Array | null): number | null {
  if (!followSpeed) return barT(emitter.burstAt);
  const first = Math.max(1, Math.ceil(barT(emitter.start) * TABLE_HZ));
  const last = Math.min(followSpeed.length - 1, Math.floor(barT(emitter.end) * TABLE_HZ));
  for (let n = first; n <= last; n++) if (followSpeed[n] >= emitter.rateStartMph) return n / TABLE_HZ;
  return null;
}

function joinSpans(spans: LiveSpan[]): LiveSpan[] {
  const joined: LiveSpan[] = [];
  for (const { from, to } of spans) {
    const last = joined.at(-1);
    if (last && from <= last.to) last.to = Math.max(last.to, to);
    else joined.push({ from, to });
  }
  return joined;
}

interface Timing {
  t0: number;
  t1: number;
  tBurst: number | null;
  burstSeconds: number;
  span: number;
}

function burstSpans({ t1, tBurst, burstSeconds, span }: Timing): LiveSpan[] {
  if (tBurst === null || tBurst > t1) return [];
  const count = burstSeconds > 0 ? Math.floor((t1 - tBurst) / burstSeconds) + 1 : 1;
  const bursts = Array.from({ length: count }, (_, index) => tBurst + index * burstSeconds);
  return joinSpans(bursts.map(from => ({ from, to: from + EMITTER_BURST_SPREAD_S + span })));
}

function flowSpans({ t0, t1, span }: Timing, rates: Float32Array): LiveSpan[] {
  const spans: LiveSpan[] = [];
  const last = Math.min(rates.length - 1, Math.ceil(t1 * TABLE_HZ));
  for (let n = Math.max(0, Math.floor(t0 * TABLE_HZ)); n <= last; n++)
    if (rates[n] > 0)
      spans.push({ from: Math.max(t0, (n - 1) / TABLE_HZ), to: Math.min(t1, (n + 1) / TABLE_HZ) + span });
  return joinSpans(spans);
}

function compileEmitter(emitter: Emitter, sig: string, sources: EmitterSources): CompiledEmitter {
  const { tableLength, layerSpeed, cameraSpeed, nextStamp } = sources;
  const table = fillTable(emitter, sources);
  const speedSource = { manual: null, camera: cameraSpeed, layer: layerSpeed, path: null }[emitter.rateSource];
  const ownPath = emitter.rateSource === 'path' ? pathSpeedOf(table, tableLength) : null;
  const followSpeed = followsLayer(emitter) ? layerSpeed : (speedSource ?? ownPath);
  const rates = new Float32Array(tableLength);
  let peakRate = 0;
  for (let n = 0; n < tableLength; n++) {
    const share = followSpeed ? followShare(followSpeed[n], emitter) : 1;
    const pulse = beatShare(n / TABLE_HZ, emitter.beatEvery, emitter.beatPulse / 100);
    rates[n] = Math.max(0, table[4 * n + RATE_CELL]) * share * pulse;
    table[4 * n + RATE_CELL] = rates[n];
    peakRate = Math.max(peakRate, rates[n]);
  }

  const explodes = emitter.mode === 'explode';
  const longest = 1 + emitter.lifeVar / 100;
  const maxLife = Math.max(EMITTER_MIN_LIFE, emitter.life * longest);
  const childMaxLife = emitter.childMode === 'none' ? 0 : Math.max(EMITTER_MIN_LIFE, emitter.childLife * longest);
  const span = maxLife + Math.max(emitter.trail, childMaxLife);
  const cycle = emitter.childMode === 'along' ? Math.max(maxLife + emitter.trail, childMaxLife) : span;
  const samples = emitter.trail > 0 ? EMITTER_TRAIL_SAMPLES : 1;
  const children = emitter.childMode === 'none' ? 0 : Math.max(1, Math.round(emitter.childCount));

  const t0 = barT(emitter.start);
  const t1 = barT(emitter.end);
  const burstSeconds = explodes ? emitter.burstEvery * BEAT : 0;
  const burstGroups = explodes ? (burstSeconds > 0 ? Math.ceil((span + EMITTER_BURST_SPREAD_S) / burstSeconds) : 1) : 0;
  const perBurst = Math.max(1, Math.round(emitter.burst));
  const wantedSlots = explodes ? perBurst * burstGroups : Math.max(1, Math.ceil(peakRate * cycle));
  const room = Math.floor(EMITTER_POOL_MAX / Math.max(samples, children));
  const slots = explodes
    ? Math.max(1, Math.min(perBurst, Math.floor(room / burstGroups))) * burstGroups
    : Math.min(wantedSlots, room);
  const timing: Timing = { t0, t1, tBurst: burstMoment(emitter, followSpeed), burstSeconds, span };

  return {
    ...emitter,
    life: Math.max(EMITTER_MIN_LIFE, emitter.life),
    sig,
    t0,
    t1,
    bornFrom: emitter.prewarm && !explodes ? t0 - span : t0,
    tBurst: timing.tBurst ?? t1 + 1,
    burstSeconds,
    burstGroups,
    live: explodes ? burstSpans(timing) : flowSpans(timing, rates),
    table,
    rates,
    followSpeed,
    curves: bakeLife(emitter),
    childColors: bakeStops(emitter.childStops),
    hasField: [PULL_CELL, SPIN_CELL].some(cell => laneIsUsed(table, tableLength, cell)),
    rateMax: slots / cycle,
    wantedSlots,
    slots,
    samples,
    children,
    cycle,
    maxLife,
    span,
    step: Math.max(1 / EMITTER_FLIGHT.stepsPerSecond, Math.max(maxLife, childMaxLife) / EMITTER_FLIGHT.maxSteps),
    stamp: nextStamp(),
  };
}

function laneIsUsed(table: Float32Array, tableLength: number, cell: number): boolean {
  const start = Math.floor(cell / 4) * tableLength * 4 + (cell % 4);
  for (let n = 0; n < tableLength; n++) if (table[start + 4 * n] !== 0) return true;
  return false;
}

export function compileEmitters(sources: EmitterSources): CompiledEmitter[] {
  const { project, previous, motionStamp, depthInputs } = sources;
  return project.emitters
    .filter(({ enabled }) => enabled)
    .map(emitter => {
      const keyframes = Object.keys(project.anim)
        .filter(path => path.startsWith(`em:${emitter.id}.`))
        .sort()
        .map(path => [path, project.anim[path]]);
      const follows = followsLayer(emitter) || emitter.rateSource === 'camera';
      const depth = isOnPicture(emitter) ? depthInputs : [];
      const sig = JSON.stringify([emitter, keyframes, follows ? motionStamp : 0, depth]);
      return (
        previous.find(({ id, sig: before }) => id === emitter.id && before === sig) ??
        compileEmitter(emitter, sig, sources)
      );
    });
}
