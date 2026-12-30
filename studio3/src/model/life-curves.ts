import { DEFAULT_LIFE_COLOR_SHARE, LIFE_CURVE_SAMPLES, MAX_COLOR_STOPS, MIN_COLOR_STOPS } from '../constants.ts';
import type { ColorStop, FallOff, FallOffColorMode, Rgb } from './types.ts';

export type LinearColor = readonly [number, number, number];

interface CurveShape {
  name: string;
  at: (age: number) => number;
}

interface ColorPreset {
  name: string;
  stops: ColorStop[];
}

interface BakedColors {
  firstStopColor: LinearColor;
  firstStopWeight: Float32Array;
  otherStops: Float32Array;
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

const smoothStep = (from: number, to: number, value: number) => {
  const share = clamp01((value - from) / (to - from));
  return share * share * (3 - 2 * share);
};

const fadeLate = (age: number) => 1 - smoothStep(0.55, 1, age);
const inAndOut = (age: number) => smoothStep(0, 0.12, age) * (1 - smoothStep(0.6, 1, age));

const sampleShape = (shape: (age: number) => number) =>
  Array.from({ length: LIFE_CURVE_SAMPLES }, (_, index) => clamp01(shape(index / (LIFE_CURVE_SAMPLES - 1))));

export const CURVE_SHAPES: CurveShape[] = [
  { name: 'Constant', at: () => 1 },
  { name: 'Shrink', at: age => 1 - age },
  { name: 'Grow', at: age => age },
  { name: 'Swell', at: age => Math.sin(Math.PI * age) },
  { name: 'Pop', at: age => Math.min(1, age * 8) * (1 - age) ** 1.5 * 1.4 },
  { name: 'Fade late', at: fadeLate },
  { name: 'In & out', at: inAndOut },
  { name: 'Flicker', at: age => 0.55 + 0.45 * Math.sin(age * 37.7) * Math.sin(age * 13.1 + 1.3) },
];

export const DEFAULT_SIZE_CURVE = sampleShape(age => 1 - age);

export const CONSTANT_SIZE_CURVE = sampleShape(() => 1);

export const LIFE_IN_OUT_CURVE = sampleShape(inAndOut);

export const LIFE_LATE_FADE_CURVE = sampleShape(fadeLate);

export const LIFE_BILLOW_CURVE = sampleShape(age => 0.35 + 0.65 * Math.sqrt(age));

export const curveFromShape = (shape: CurveShape) => sampleShape(shape.at);

export const flipCurve = (curve: readonly number[]) => [...curve].reverse();

export const smoothCurve = (curve: readonly number[]) =>
  curve.map((value, index) => {
    const before = curve[Math.max(0, index - 1)];
    const after = curve[Math.min(curve.length - 1, index + 1)];
    return (before + 2 * value + after) / 4;
  });

export const paintCurve = (
  curve: readonly number[],
  fromAge: number,
  fromValue: number,
  toAge: number,
  toValue: number,
) => {
  const last = curve.length - 1;
  const fromIndex = Math.round(clamp01(fromAge) * last);
  const toIndex = Math.round(clamp01(toAge) * last);
  const step = fromIndex <= toIndex ? 1 : -1;
  const painted = [...curve];
  for (let index = fromIndex; ; index += step) {
    const share = toIndex === fromIndex ? 1 : (index - fromIndex) / (toIndex - fromIndex);
    painted[index] = clamp01(fromValue + (toValue - fromValue) * share);
    if (index === toIndex) break;
  }
  return painted;
};

export const hexToRgb = (hex: string): Rgb => {
  const bits = parseInt(hex.replace('#', ''), 16) || 0;
  return [((bits >> 16) & 255) / 255, ((bits >> 8) & 255) / 255, (bits & 255) / 255];
};

export const hexToLinear = (hex: string): LinearColor => {
  const bits = parseInt(hex.replace('#', ''), 16) || 0;
  const channel = (shift: number) => Math.pow(((bits >> shift) & 255) / 255, 2.2);
  return [channel(16), channel(8), channel(0)];
};

const linearToHex = (color: LinearColor) =>
  '#' +
  color
    .map(channel =>
      Math.round(Math.pow(clamp01(channel), 1 / 2.2) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');

export const sortedStops = (stops: readonly ColorStop[]) => [...stops].sort((left, right) => left.at - right.at);

interface StopBlend {
  lower: number;
  upper: number;
  share: number;
}

const blendAt = (sorted: readonly ColorStop[], age: number): StopBlend => {
  const last = sorted.length - 1;
  if (age <= sorted[0].at) return { lower: 0, upper: 0, share: 0 };
  if (age >= sorted[last].at) return { lower: last, upper: last, share: 0 };
  const upper = sorted.findIndex(stop => stop.at >= age);
  const lower = upper - 1;
  const span = sorted[upper].at - sorted[lower].at;
  return { lower, upper, share: span > 1e-6 ? (age - sorted[lower].at) / span : 1 };
};

const mixLinear = (from: LinearColor, to: LinearColor, share: number): LinearColor => [
  from[0] + (to[0] - from[0]) * share,
  from[1] + (to[1] - from[1]) * share,
  from[2] + (to[2] - from[2]) * share,
];

export const colorAtAge = (stops: readonly ColorStop[], age: number) => {
  const sorted = sortedStops(stops);
  const blend = blendAt(sorted, age);
  return linearToHex(
    mixLinear(hexToLinear(sorted[blend.lower].color), hexToLinear(sorted[blend.upper].color), blend.share),
  );
};

const bakeColors = (stops: readonly ColorStop[]): BakedColors => {
  const sorted = sortedStops(stops);
  const linear = sorted.map(stop => hexToLinear(stop.color));
  const firstStopWeight = new Float32Array(LIFE_CURVE_SAMPLES);
  const otherStops = new Float32Array(LIFE_CURVE_SAMPLES * 3);
  for (let sample = 0; sample < LIFE_CURVE_SAMPLES; sample++) {
    const blend = blendAt(sorted, sample / (LIFE_CURVE_SAMPLES - 1));
    const lowerWeight = 1 - blend.share;
    const upperWeight = blend.lower === blend.upper ? 0 : blend.share;
    firstStopWeight[sample] = (blend.lower === 0 ? lowerWeight : 0) + (blend.upper === 0 ? upperWeight : 0);
    for (let channel = 0; channel < 3; channel++) {
      const lowerPart = blend.lower === 0 ? 0 : linear[blend.lower][channel] * lowerWeight;
      const upperPart = blend.upper === 0 ? 0 : linear[blend.upper][channel] * upperWeight;
      otherStops[sample * 3 + channel] = lowerPart + upperPart;
    }
  }
  return { firstStopColor: linear[0], firstStopWeight, otherStops };
};

export const bakeStops = (stops: readonly ColorStop[]): Float32Array => {
  const { firstStopColor, firstStopWeight, otherStops } = bakeColors(stops);
  return otherStops.map((part, index) => part + firstStopColor[index % 3] * firstStopWeight[Math.floor(index / 3)]);
};

export interface BakedLife {
  curves: Float32Array;
  otherStops: Float32Array;
  firstStopColor: LinearColor;
}

export const bakeLife = ({
  sizeCurve,
  opacityCurve,
  colorStops,
}: Pick<FallOff, 'sizeCurve' | 'opacityCurve' | 'colorStops'>): BakedLife => {
  const colors = bakeColors(colorStops);
  const curves = new Float32Array(LIFE_CURVE_SAMPLES * 3);
  for (let sample = 0; sample < LIFE_CURVE_SAMPLES; sample++) {
    curves[sample * 3] = sizeCurve[sample];
    curves[sample * 3 + 1] = opacityCurve[sample];
    curves[sample * 3 + 2] = colors.firstStopWeight[sample];
  }
  return { curves, otherStops: colors.otherStops, firstStopColor: colors.firstStopColor };
};

export const COLOR_PRESETS: ColorPreset[] = [
  {
    name: 'Spark',
    stops: [
      { at: 0, color: '#ffffff' },
      { at: 0.3, color: '#ffd27a' },
      { at: 1, color: '#ff2a3d' },
    ],
  },
  {
    name: 'Fire',
    stops: [
      { at: 0, color: '#fff4d6' },
      { at: 0.25, color: '#ffc04a' },
      { at: 0.55, color: '#ff6a1f' },
      { at: 1, color: '#4a0808' },
    ],
  },
  {
    name: 'Ice',
    stops: [
      { at: 0, color: '#ffffff' },
      { at: 0.4, color: '#8fd8ff' },
      { at: 1, color: '#1b3d9a' },
    ],
  },
  {
    name: 'Neon',
    stops: [
      { at: 0, color: '#e9fbff' },
      { at: 0.35, color: '#3df2ff' },
      { at: 0.7, color: '#ff3df2' },
      { at: 1, color: '#3a2bff' },
    ],
  },
  {
    name: 'Ash',
    stops: [
      { at: 0, color: '#ffffff' },
      { at: 0.5, color: '#9a9a9a' },
      { at: 1, color: '#1a1a1a' },
    ],
  },
  {
    name: 'Gold',
    stops: [
      { at: 0, color: '#fffbe8' },
      { at: 0.4, color: '#ffc843' },
      { at: 1, color: '#7a4a00' },
    ],
  },
];

export const defaultColorStops = (accent: string): ColorStop[] => [
  { at: 0, color: '#ffffff' },
  { at: 1, color: accent },
];

export const canAddStop = (stops: readonly ColorStop[]) => stops.length < MAX_COLOR_STOPS;
export const canRemoveStop = (stops: readonly ColorStop[]) => stops.length > MIN_COLOR_STOPS;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
export const isHex = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
const numberOr = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

const legacyEase = (age: number, ease: unknown) =>
  ease === 'smooth' ? age * age * (3 - 2 * age) : ease === 'in' ? age * age : ease === 'out' ? 1 - (1 - age) ** 2 : age;

const legacyRamp = (raw: Record<string, unknown>, age: number) => {
  const middle = Math.min(0.99, Math.max(0.01, numberOr(raw.sizeMid, 50) / 100));
  const start = numberOr(raw.sizeA, 100) / 100;
  const centre = numberOr(raw.sizeM, 60) / 100;
  const end = numberOr(raw.sizeB, 0) / 100;
  if (age < middle) return start + (centre - start) * legacyEase(age / middle, raw.sizeEase);
  return centre + (end - centre) * legacyEase((age - middle) / (1 - middle), raw.sizeEase);
};

const LEGACY_SIZE_SHAPES: Record<string, (raw: Record<string, unknown>, age: number) => number> = {
  constant: () => 1,
  grow: (_, age) => 0.3 + 0.7 * age,
  shrink: (_, age) => 1 - 0.85 * age,
  pulse: (_, age) => Math.sqrt(Math.max(Math.sin(Math.PI * age), 0)),
  ramp: legacyRamp,
};

const storedCurve = (stored: unknown) =>
  Array.isArray(stored) && stored.length === LIFE_CURVE_SAMPLES && stored.every(value => typeof value === 'number')
    ? stored.map(value => clamp01(value))
    : null;

export const readSizeCurve = (raw: Record<string, unknown>) => {
  const stored = storedCurve(raw.sizeCurve);
  if (stored) return stored;
  const legacy = LEGACY_SIZE_SHAPES[String(raw.sizeLife)] ?? LEGACY_SIZE_SHAPES.shrink;
  return sampleShape(age => legacy(raw, age));
};

const LEGACY_OPACITY_CURVES: Record<string, number[]> = {
  fade: DEFAULT_SIZE_CURVE,
  inout: LIFE_IN_OUT_CURVE,
  constant: CONSTANT_SIZE_CURVE,
};

export const readOpacityCurve = (raw: Record<string, unknown>) =>
  storedCurve(raw.opacityCurve) ?? LEGACY_OPACITY_CURVES[String(raw.opLife)] ?? LIFE_IN_OUT_CURVE;

const legacyColorStops = (raw: Record<string, unknown>, accent: string): ColorStop[] => {
  const start = isHex(raw.color) ? raw.color : '#ffffff';
  const end = isHex(raw.color2) ? raw.color2 : accent;
  const middle = isHex(raw.color3) ? raw.color3 : null;
  if (raw.colStops === '3' && middle)
    return [
      { at: 0, color: start },
      { at: clamp01(numberOr(raw.colMid, 35) / 100), color: middle },
      { at: 1, color: end },
    ];
  return [
    { at: 0, color: start },
    { at: 1, color: end },
  ];
};

export const readColorStops = (raw: Record<string, unknown>, accent: string): ColorStop[] => {
  const stored = raw.colorStops;
  if (Array.isArray(stored)) {
    const valid = stored
      .filter(isRecord)
      .filter(stop => typeof stop.at === 'number' && isHex(stop.color))
      .map(stop => ({ at: clamp01(numberOr(stop.at, 0)), color: String(stop.color) }))
      .slice(0, MAX_COLOR_STOPS);
    if (valid.length >= MIN_COLOR_STOPS) return valid;
  }
  return legacyColorStops(raw, accent);
};

const FALL_OFF_COLOR_MODES: readonly FallOffColorMode[] = ['picture', 'pictureToStops', 'stops'];

export const defaultFallOff = (accent: string): FallOff => ({
  sizeCurve: CONSTANT_SIZE_CURVE,
  opacityCurve: LIFE_LATE_FADE_CURVE,
  colorMode: 'picture',
  colorStops: defaultColorStops(accent),
  colorShare: DEFAULT_LIFE_COLOR_SHARE,
});

export const readFallOff = (raw: unknown, accent: string): FallOff => {
  const fallback = defaultFallOff(accent);
  if (!isRecord(raw)) return fallback;
  const colorMode = FALL_OFF_COLOR_MODES.find(mode => mode === raw.colorMode) ?? fallback.colorMode;
  return {
    sizeCurve: storedCurve(raw.sizeCurve) ?? fallback.sizeCurve,
    opacityCurve: storedCurve(raw.opacityCurve) ?? fallback.opacityCurve,
    colorMode,
    colorStops: readColorStops(raw, accent),
    colorShare: Math.min(100, Math.max(0, numberOr(raw.colorShare, fallback.colorShare))),
  };
};

const FALL_OFF_COLOR_CODE: Record<FallOffColorMode, number> = { picture: 0, pictureToStops: 1, stops: 2 };

export interface CompiledFallOff extends BakedLife {
  colorCode: number;
  colorShare: number;
}

export const compileFallOff = (fallOff: FallOff): CompiledFallOff => {
  return {
    ...bakeLife(fallOff),
    colorCode: FALL_OFF_COLOR_CODE[fallOff.colorMode],
    colorShare: fallOff.colorShare / 100,
  };
};
