import { clamp, smooth } from '../model/song.ts';
import {
  BODY_INSIDE_RADIUS,
  BODY_STEP_MIN,
  BODY_STEP_RADIUS,
  BODY_UNDERLAP_FADE,
  BODY_UNDERLAP_GAP,
  BODY_UNDERLAP_OUTLINE_STEP,
  BODY_UNDERLAP_RADIUS,
  BODY_UNDERLAP_SHADOW,
  BODY_UNDERLAP_SOURCE_RADIUS,
  PERSON_BACK_SHARE,
  PERSON_ROUND_RADII,
  PERSON_ROUNDNESS,
  PLANE_HALF_WIDTH,
} from '../constants.ts';
import { blurTwice, boxBlur, pushPull, rangeFilter } from './image-ops.ts';

const NO_BODY_Z = 9;

const BODY_THICKNESS = PERSON_ROUNDNESS * (1 + PERSON_BACK_SHARE);

export interface BodyUnderlap {
  share: Float32Array;
  z: Float32Array;
  color: Float32Array;
}

function bodyVolume(
  z: Float32Array,
  subject: Float32Array,
  width: number,
  height: number,
  body: number,
  reach: (radius: number) => number,
): Float32Array {
  const count = width * height;
  const subjectOnly = new Float32Array(count);
  for (let k = 0; k < count; k++) subjectOnly[k] = subject[k] ? z[k] : 5;
  const envelope = rangeFilter(subjectOnly, width, height, reach(25)).min;
  const envelopeWeight = new Float32Array(count);
  const envelopeValue = new Float32Array(count);
  const membership = new Float32Array(count);
  for (let k = 0; k < count; k++) {
    const valid = subject[k] && envelope[k] < 1.9;
    envelopeWeight[k] = valid ? 1 : 0;
    envelopeValue[k] = valid ? envelope[k] : 0;
    membership[k] = subject[k];
  }
  let values: Float32Array = envelopeValue;
  let weights: Float32Array = envelopeWeight;
  let inside: Float32Array = membership;
  for (let pass = 0; pass < 2; pass++) {
    values = boxBlur(values, width, height, reach(12));
    weights = boxBlur(weights, width, height, reach(12));
  }
  for (let pass = 0; pass < 3; pass++) inside = boxBlur(inside, width, height, reach(8));
  const volume = new Float32Array(count);
  for (let k = 0; k < count; k++) {
    if (!subject[k]) continue;
    const under = weights[k] > 0.05 ? values[k] / weights[k] : z[k];
    const edge = 1 - smooth((inside[k] - 0.5) / 0.45);
    volume[k] = Math.max(0, Math.min(z[k] - under, 0.35), body * edge);
  }
  return volume;
}

export function steadyOutline(
  z: Float32Array,
  person: Float32Array,
  width: number,
  height: number,
  radius: number,
): void {
  const weight = blurTwice(person, width, height, radius);
  const average = blurTwice(
    z.map((value, k) => value * person[k]),
    width,
    height,
    radius,
  );
  for (let k = 0; k < z.length; k++) {
    if (!person[k]) continue;
    const edge = 1 - smooth((weight[k] - 0.5) / 0.45);
    z[k] += edge * (average[k] / weight[k] - z[k]);
  }
}

function roundBody(
  person: Float32Array,
  width: number,
  height: number,
  reach: (radius: number) => number,
): Float32Array {
  const unitsPerPixel = (2 * PLANE_HALF_WIDTH) / width;
  let round: Float32Array = new Float32Array(person.length);
  for (const tunedRadius of PERSON_ROUND_RADII) {
    const radius = reach(tunedRadius);
    const half = Math.max(1, Math.round(radius / 2));
    const inside = blurTwice(person, width, height, half);
    for (let k = 0; k < round.length; k++)
      if (person[k]) round[k] = Math.max(round[k], radius * unitsPerPixel * Math.sqrt(clamp(2 * inside[k] - 1, 0, 1)));
  }
  round = boxBlur(round, width, height, reach(3));
  return round.map((value, k) => (person[k] ? value : 0));
}

export function thingVolume(
  z: Float32Array,
  things: Float32Array,
  width: number,
  height: number,
  body: number,
  reach: (radius: number) => number,
): Float32Array {
  const round = roundBody(things, width, height, reach);
  return bodyVolume(z, things, width, height, body, reach).map((value, k) =>
    Math.min(value, BODY_THICKNESS * round[k]),
  );
}

function medianWithin(values: Float32Array, mask: Float32Array): number {
  const samples: number[] = [];
  for (let k = 0; k < values.length; k += 5) if (mask[k]) samples.push(values[k]);
  samples.sort((a, b) => a - b);
  return samples.length ? samples[samples.length >> 1] : 0;
}

export function bodyUnderlap(
  z: Float32Array,
  color: Float32Array,
  plate: Float32Array,
  person: Float32Array,
  width: number,
  height: number,
  reach: (radius: number) => number,
): BodyUnderlap {
  const bodyZ = z.map((value, k) => (person[k] ? value : NO_BODY_Z));
  const besideStep = rangeFilter(bodyZ, width, height, reach(BODY_STEP_RADIUS)).min;
  const stepBottom = besideStep.map((bottom, k) => (person[k] && z[k] - bottom > BODY_STEP_MIN ? bottom : NO_BODY_Z));
  const bottomNearby = rangeFilter(stepBottom, width, height, reach(BODY_UNDERLAP_RADIUS)).min;
  const besideBody = Uint8Array.from(z, (value, k) => (person[k] && value - bottomNearby[k] > BODY_STEP_MIN ? 1 : 0));
  const topNearby = rangeFilter(bodyZ, width, height, reach(BODY_UNDERLAP_SOURCE_RADIUS)).max;
  const farRim = person.map((inside, k) => (inside && !besideBody[k] && topNearby[k] - z[k] > BODY_STEP_MIN ? 1 : 0));
  const insideShare = blurTwice(person, width, height, reach(BODY_INSIDE_RADIUS));
  const farZ = pushPull(z, farRim, width, height, 1);
  const hidden = Float32Array.from(besideBody, (beside, k) =>
    beside && z[k] - farZ[k] > BODY_STEP_MIN + BODY_UNDERLAP_OUTLINE_STEP * (1 - insideShare[k]) ? 1 : 0,
  );
  const rimNearby = blurTwice(farRim, width, height, reach(BODY_UNDERLAP_SHADOW.radius));
  const farColor = pushPull(color, farRim, width, height, 3);
  const shadedColor = farColor.map((value, index) => {
    const k = Math.floor(index / 3);
    const nearRim = smooth(rimNearby[k] / BODY_UNDERLAP_SHADOW.rimShare);
    return value * nearRim + Math.min(value, plate[4 * k + (index % 3)]) * (1 - nearRim);
  });
  const faded = blurTwice(hidden, width, height, reach(BODY_UNDERLAP_FADE));
  return {
    share: hidden.map((inside, k) => inside * smooth(2 * faded[k] - 0.6)),
    z: farZ.map((far, k) => Math.min(far, z[k] - BODY_UNDERLAP_GAP)),
    color: shadedColor,
  };
}

export function roundPerson(
  z: Float32Array,
  person: Float32Array,
  width: number,
  height: number,
  reach: (radius: number) => number,
): void {
  const round = roundBody(person, width, height, reach);
  const middle = medianWithin(round, person);
  for (let k = 0; k < z.length; k++) if (person[k]) z[k] += PERSON_ROUNDNESS * (round[k] - middle);
}
