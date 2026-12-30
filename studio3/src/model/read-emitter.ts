import { EMITTER_LEGACY_TRIGGER, EMITTER_MIN_BARS } from '../constants.ts';
import { LOGO_EMITTER_SUBJECT, readSubject } from './elements.ts';
import { ALL_EMITTER_PARAMS } from './emitter-params.ts';
import { draftEmitter } from './emitter-presets.ts';
import { isHex, readColorStops, readOpacityCurve, readSizeCurve } from './life-curves.ts';
import { clamp } from './song.ts';
import type { Emitter, ParamSpec, ParamValue } from './types.ts';

type Loose = Record<string, unknown>;

const LEGACY_TRIGGER_SOURCE = { always: 'manual', speed: 'layer', camera: 'camera' } as const;
type LegacyTrigger = keyof typeof LEGACY_TRIGGER_SOURCE;
const isLegacyTrigger = (value: unknown): value is LegacyTrigger =>
  typeof value === 'string' && Object.hasOwn(LEGACY_TRIGGER_SOURCE, value);

const finiteOr = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

const readField = (spec: ParamSpec, value: unknown): ParamValue => {
  if (spec.type === 'num') return clamp(finiteOr(value, spec.def), spec.min, spec.max);
  if (spec.type === 'select') return typeof value === 'string' && Object.hasOwn(spec.options, value) ? value : spec.def;
  if (spec.type === 'color') return isHex(value) ? value : spec.def;
  return typeof value === 'boolean' ? value : spec.def;
};

const readRateSource = (raw: Loose): Partial<Emitter> => {
  if (typeof raw.rateSource === 'string') return {};
  const startMph = finiteOr(raw.trigMph, EMITTER_LEGACY_TRIGGER.mph);
  return {
    rateSource: LEGACY_TRIGGER_SOURCE[isLegacyTrigger(raw.trigger) ? raw.trigger : 'always'],
    rateStartMph: startMph,
    rateFullMph: startMph + finiteOr(raw.trigRamp, EMITTER_LEGACY_TRIGGER.rampMph),
  };
};

const readRestingRate = (raw: Loose): Partial<Emitter> =>
  'rateRest' in raw || raw.rateSource === 'manual' ? {} : { rateRest: 0 };

const readFirstGeneration = (raw: Loose): Partial<Emitter> => {
  if ('look' in raw) return {};
  return {
    ...(raw.type === 'logo' ? { type: 'picture', subject: LOGO_EMITTER_SUBJECT } : {}),
    hollow: raw.type === 'disc' ? 100 : 0,
    inFront: raw.mode === 'explode',
  };
};

export function readEmitter(raw: Loose, accent: string, mediaIds: string[]): Omit<Emitter, 'id'> {
  const start = finiteOr(raw.start, 0);
  return {
    ...draftEmitter(typeof raw.name === 'string' && raw.name ? raw.name : 'Emitter', {}),
    ...Object.fromEntries(ALL_EMITTER_PARAMS.map(spec => [spec.key, readField(spec, raw[spec.key])])),
    ...(typeof raw.subject === 'string' ? { subject: readSubject(raw.subject, mediaIds) } : {}),
    ...readRateSource(raw),
    ...readRestingRate(raw),
    ...readFirstGeneration(raw),
    sizeCurve: readSizeCurve(raw),
    opacityCurve: readOpacityCurve(raw),
    colorStops: readColorStops(raw, accent),
    childStops: readColorStops({ colorStops: raw.childStops }, accent),
    start,
    end: Math.max(start + EMITTER_MIN_BARS, finiteOr(raw.end, start + 4)),
    enabled: raw.enabled !== false,
  };
}
