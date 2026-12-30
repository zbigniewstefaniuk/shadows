import { clamp, smooth } from '../model/song.ts';
import type { MediaItem } from '../model/types.ts';
import {
  BACKDROP_ISLAND_RADIUS,
  BACKDROP_ISLAND_WEIGHT,
  BITMAP_OPTIONS,
  BODY_INSIDE_RADIUS,
  BODY_STEP_MIN,
  BODY_STEP_RADIUS,
  BODY_UNDERLAP_FADE,
  BODY_UNDERLAP_GAP,
  BODY_UNDERLAP_OUTLINE_STEP,
  BODY_UNDERLAP_RADIUS,
  DEPTH_REFERENCE_DISTANCE,
  DETAIL_CEILING_PERCENTILE,
  EDGE_COLOR_SELF_WEIGHT,
  GEO_FAR,
  GEO_NEAR,
  GEO_PRIOR_FOV_DEGREES,
  GEO_PRIOR_SHIFT,
  GEO_SUBJECT_GAIN_MAX,
  GEO_SUBJECT_Z,
  PERSON_BACK_SHARE,
  PERSON_BACKDROP_COVERAGE,
  PERSON_EDGE_BAND,
  PERSON_FILL_BLUR,
  PERSON_MATTE_CUT,
  PERSON_OUTLINE_BLUR,
  PERSON_ROUND_RADII,
  PERSON_ROUNDNESS,
  PERSON_SHARE_MIN,
  PLANE_HALF_WIDTH,
  SILHOUETTE_DETAIL_BAND,
} from '../constants.ts';
import {
  blur121,
  boxBlur,
  capThin,
  histogramPercentile,
  layerBlur121,
  pushPull,
  rangeFilter,
  softenSteps,
  splitDepth,
} from './image-ops.ts';
import { fetchFile } from '../server/request.ts';

const NO_BODY_Z = 9;
const BODY_THICKNESS = PERSON_ROUNDNESS * (1 + PERSON_BACK_SHARE);

interface DepthGeo {
  shift: number;
  focalPixels: number;
  metresScale: number;
  measured: boolean;
}

export interface FrameGeo extends DepthGeo {
  halfHeightTan: number;
}

interface GreyMap {
  bitmap: ImageBitmap;
  packed: boolean;
}

export interface LoadedDepth extends GreyMap {
  geo: DepthGeo | null;
  person: ImageBitmap | null;
}

interface GeoJson {
  a: number;
  b: number;
  fpx: number;
}

const isGeoJson = (value: unknown): value is GeoJson =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as GeoJson).a === 'number' &&
  typeof (value as GeoJson).b === 'number' &&
  typeof (value as GeoJson).fpx === 'number';

async function fetchBitmap(url: string): Promise<ImageBitmap | null> {
  const response = await fetchFile(url);
  if (!response.ok) return null;
  return createImageBitmap(await response.blob(), BITMAP_OPTIONS).catch(() => null);
}

async function fetchGeo(url: string): Promise<GeoJson | null> {
  const response = await fetchFile(url);
  if (!response.ok) return null;
  const json: unknown = await response.json().catch(() => null);
  return isGeoJson(json) ? json : null;
}

function depthFiles(depth: string) {
  const base = depth.replace(/_depth\.png$/, '');
  return { small: depth, large: base + '_depthL.png', geo: base + '_geo.json', person: base + '_person.png' };
}

export const photoFiles = (photo: MediaItem): string[] =>
  photo.depth ? [photo.src, ...Object.values(depthFiles(photo.depth))] : [photo.src];

export async function loadDepth(media: MediaItem, legacy = false): Promise<LoadedDepth> {
  if (!media.depth) throw new Error('no depth map for ' + media.id);
  const files = depthFiles(media.depth);
  if (!legacy) {
    const bitmap = await fetchBitmap(files.large);
    if (bitmap) {
      const json = await fetchGeo(files.geo);
      const geo: DepthGeo =
        json && json.a > 0 && json.fpx > 0
          ? { shift: json.b / json.a, focalPixels: json.fpx, metresScale: 1 / json.a, measured: true }
          : {
              shift: GEO_PRIOR_SHIFT,
              focalPixels: (0.5 * bitmap.width) / Math.tan((GEO_PRIOR_FOV_DEGREES * Math.PI) / 360),
              metresScale: 0,
              measured: false,
            };
      return { bitmap, packed: true, geo, person: await fetchBitmap(files.person) };
    }
  }
  const small = await fetchBitmap(files.small);
  if (small) return { bitmap: small, packed: false, geo: null, person: null };
  const large = await fetchBitmap(files.large);
  if (large) return { bitmap: large, packed: true, geo: null, person: null };
  throw new Error('could not load the depth map for ' + media.id);
}

export function coverDepth(depth: GreyMap, width: number, height: number, focusX = 0.5, focusY = 0.5): Float32Array {
  const sourceWidth = depth.bitmap.width;
  const sourceHeight = depth.bitmap.height;
  const context = new OffscreenCanvas(sourceWidth, sourceHeight).getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('no 2d canvas');
  context.drawImage(depth.bitmap, 0, 0);
  const pixels = context.getImageData(0, 0, sourceWidth, sourceHeight).data;
  const source = new Float32Array(sourceWidth * sourceHeight);
  for (let k = 0; k < sourceWidth * sourceHeight; k++)
    source[k] = depth.packed ? (pixels[4 * k] * 256 + pixels[4 * k + 1]) / 65535 : pixels[4 * k] / 255;
  const scale = Math.max(width / sourceWidth, height / sourceHeight);
  const offsetX = clamp(width / 2 - focusX * sourceWidth * scale, width - sourceWidth * scale, 0);
  const offsetY = clamp(height / 2 - focusY * sourceHeight * scale, height - sourceHeight * scale, 0);
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const sy = clamp((y + 0.5 - offsetY) / scale - 0.5, 0, sourceHeight - 1);
    const y0 = Math.floor(sy);
    const y1 = Math.min(sourceHeight - 1, y0 + 1);
    const ty = sy - y0;
    for (let x = 0; x < width; x++) {
      const sx = clamp((x + 0.5 - offsetX) / scale - 0.5, 0, sourceWidth - 1);
      const x0 = Math.floor(sx);
      const x1 = Math.min(sourceWidth - 1, x0 + 1);
      const tx = sx - x0;
      out[y * width + x] =
        source[y0 * sourceWidth + x0] * ((1 - tx) * (1 - ty)) +
        source[y0 * sourceWidth + x1] * (tx * (1 - ty)) +
        source[y1 * sourceWidth + x0] * ((1 - tx) * ty) +
        source[y1 * sourceWidth + x1] * (tx * ty);
    }
  }
  return out;
}

interface GeoDepth {
  z: Float32Array;
  gain: number;
  body: number;
}

function geoDepth(
  depth: Float32Array,
  anchor: Float32Array,
  count: number,
  geo: FrameGeo,
  threshold: number,
): GeoDepth {
  const shift = geo.shift;
  const subjectSamples: number[] = [];
  for (let k = 0; k < count; k += 3) if (anchor[k] > 0.5) subjectSamples.push(depth[k] + shift);
  subjectSamples.sort((a, b) => a - b);
  const subjectInverse = subjectSamples.length ? subjectSamples[subjectSamples.length >> 1] : 0.8 + shift;
  const inverseMin = Math.max(0.004, subjectInverse / 25);
  const realGain = (DEPTH_REFERENCE_DISTANCE - GEO_SUBJECT_Z) / (DEPTH_REFERENCE_DISTANCE * geo.halfHeightTan);
  const subjectGain = Math.min(realGain, GEO_SUBJECT_GAIN_MAX);
  const backgroundGain = realGain - subjectGain;
  const relativeDistance = (value: number) => subjectInverse / Math.max(value + shift, inverseMin);
  const splitDistance = relativeDistance(threshold);
  const z = new Float32Array(count);
  for (let k = 0; k < count; k++) {
    const distance = relativeDistance(depth[k]);
    const offset = subjectGain * (distance - 1) + backgroundGain * Math.max(0, distance - splitDistance);
    z[k] =
      GEO_SUBJECT_Z - (offset > 0 ? GEO_FAR * Math.tanh(offset / GEO_FAR) : -GEO_NEAR * Math.tanh(-offset / GEO_NEAR));
  }
  const subjectMetres = geo.metresScale ? geo.metresScale / subjectInverse : 0;
  const body = clamp(subjectMetres ? (subjectGain * 0.25) / subjectMetres : 0.1, 0.04, 0.2);
  return { z, gain: subjectGain, body };
}

interface BodyUnderlap {
  share: Float32Array;
  z: Float32Array;
  color: Float32Array;
}

export interface DepthLayers {
  threshold: number;
  foreground: Float32Array;
  z: Float32Array;
  ring: Uint8Array;
  plate: Float32Array;
  color: Float32Array;
  fill: Float32Array;
  detail: Float32Array;
  mask: Uint8Array;
  maskWidth: number;
  maskHeight: number;
  occlusionDepths: number[];
  volume: Float32Array | null;
  underlap: BodyUnderlap | null;
  realScale: boolean;
}

function snapEdges(
  depth: Float32Array,
  color: Float32Array,
  width: number,
  height: number,
  radius: number,
): Float32Array {
  const range = rangeFilter(depth, width, height, radius);
  const snapped = depth.slice();
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const k = y * width + x;
      const low = range.min[k];
      const span = range.max[k] - low;
      if (span < 0.08) continue;
      const middle = low + span / 2;
      const band = span * 0.2;
      const value = depth[k];
      let nearCount = 0;
      let farCount = 0;
      let nearDepth = 0;
      let farDepth = 0;
      let nearR = 0;
      let nearG = 0;
      let nearB = 0;
      let farR = 0;
      let farG = 0;
      let farB = 0;
      for (let j = Math.max(0, y - radius), endJ = Math.min(height - 1, y + radius); j <= endJ; j++)
        for (let i = Math.max(0, x - radius), endI = Math.min(width - 1, x + radius); i <= endI; i++) {
          const q = j * width + i;
          const v = depth[q];
          if (v > middle + band) {
            nearCount++;
            nearDepth += v;
            nearR += color[3 * q];
            nearG += color[3 * q + 1];
            nearB += color[3 * q + 2];
          } else if (v < middle - band) {
            farCount++;
            farDepth += v;
            farR += color[3 * q];
            farG += color[3 * q + 1];
            farB += color[3 * q + 2];
          }
        }
      if (!nearCount || !farCount) continue;
      const r = color[3 * k];
      const g = color[3 * k + 1];
      const b = color[3 * k + 2];
      const nearError = (r - nearR / nearCount) ** 2 + (g - nearG / nearCount) ** 2 + (b - nearB / nearCount) ** 2;
      const farError = (r - farR / farCount) ** 2 + (g - farG / farCount) ** 2 + (b - farB / farCount) ** 2;
      const front = 0.55 * (farError / (nearError + farError + 1)) + 0.45 * ((value - low) / span) > 0.5;
      if (front ? value > middle + band : value < middle - band) continue;
      snapped[k] = front ? nearDepth / nearCount : farDepth / farCount;
    }
  return snapped;
}

function smoothWithinSurfaces(depth: Float32Array, width: number, height: number): Float32Array {
  const count = width * height;
  let current = depth;
  const temp = new Float32Array(count);
  for (let iteration = 0; iteration < 2; iteration++) {
    const out = new Float32Array(count);
    for (let pass = 0; pass < 2; pass++) {
      const source = pass ? temp : current;
      const target = pass ? out : temp;
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
          const k = y * width + x;
          const center = source[k];
          let sum = 0;
          let samples = 0;
          for (let j = -2; j <= 2; j++) {
            const v =
              source[
                pass
                  ? Math.min(height - 1, Math.max(0, y + j)) * width + x
                  : y * width + Math.min(width - 1, Math.max(0, x + j))
              ];
            if (Math.abs(v - center) < 0.035) {
              sum += v;
              samples++;
            }
          }
          target[k] = sum / samples;
        }
    }
    current = out;
  }
  return current;
}

function relief(
  depth: Float32Array,
  foreground: Float32Array,
  threshold: number,
  subjectHistogram: Float64Array,
  backgroundHistogram: Float64Array,
): Float32Array {
  const capFront = Math.max(0.02, histogramPercentile(subjectHistogram, 0.985) - threshold);
  const capBack = Math.max(0.02, threshold - histogramPercentile(backgroundHistogram, 0.015));
  const gainFront = clamp(0.3 / Math.max(0.06, capFront), 0.25, 0.85);
  const gainBack = clamp(0.5 / Math.max(0.06, capBack), 0.3, 1.1);
  const pop = 0.3;
  const z = new Float32Array(depth.length);
  for (let k = 0; k < depth.length; k++) {
    const excess = depth[k] - threshold;
    z[k] =
      (excess >= 0 ? gainFront * Math.min(excess, 1.1 * capFront) : gainBack * Math.max(excess, -1.1 * capBack)) -
      pop * (1 - foreground[k]);
  }
  return z;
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

function detailField(color: Float32Array, subject: Float32Array, width: number, height: number): Float32Array {
  const count = width * height;
  const luma = new Float32Array(count);
  for (let k = 0; k < count; k++)
    luma[k] = (0.2126 * color[3 * k] + 0.7152 * color[3 * k + 1] + 0.0722 * color[3 * k + 2]) / 255;
  const gradient = new Float32Array(count);
  for (let y = 1; y < height - 1; y++)
    for (let x = 1; x < width - 1; x++) {
      const k = y * width + x;
      gradient[k] = Math.hypot(luma[k + 1] - luma[k - 1], luma[k + width] - luma[k - width]);
    }
  const spread = blur121(blur121(gradient, width, height, 1), width, height, 1);
  const samples: number[] = [];
  for (let k = 0; k < count; k += 7) samples.push(spread[k]);
  samples.sort((a, b) => a - b);
  const ceiling = Math.max(1e-4, samples[Math.floor(DETAIL_CEILING_PERCENTILE * (samples.length - 1))]);
  const silhouette = rangeFilter(subject, width, height, SILHOUETTE_DETAIL_BAND);
  const detail = new Float32Array(count);
  for (let k = 0; k < count; k++)
    detail[k] = Math.max(clamp(spread[k] / ceiling, 0, 1), silhouette.max[k] - silhouette.min[k]);
  return detail;
}

function personMask(matte: Float32Array): Float32Array | null {
  const mask = matte.map(value => (value > PERSON_MATTE_CUT ? 1 : 0));
  const share = mask.reduce((sum, inside) => sum + inside, 0) / mask.length;
  return share < PERSON_SHARE_MIN ? null : mask;
}

function detachPerson(
  depth: Float32Array,
  person: Float32Array,
  width: number,
  height: number,
  band: number,
): Float32Array {
  const around = rangeFilter(person, width, height, band);
  const outside = around.max.map(value => 1 - value);
  const insideDepth = pushPull(depth, around.min, width, height, 1);
  const outsideDepth = pushPull(depth, outside, width, height, 1);
  return depth.map((value, k) => {
    if (person[k]) return around.min[k] ? value : insideDepth[k];
    return outside[k] ? value : outsideDepth[k];
  });
}

function blurTwice(values: Float32Array, width: number, height: number, radius: number): Float32Array {
  return boxBlur(boxBlur(values, width, height, radius), width, height, radius);
}

function steadyOutline(z: Float32Array, person: Float32Array, width: number, height: number, radius: number): void {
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

function thingVolume(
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

function bodyUnderlap(
  z: Float32Array,
  color: Float32Array,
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
  const visibleBody = person.map((inside, k) => (besideBody[k] ? 0 : inside));
  const insideShare = blurTwice(person, width, height, reach(BODY_INSIDE_RADIUS));
  const farZ = pushPull(z, visibleBody, width, height, 1);
  const hidden = Float32Array.from(besideBody, (beside, k) =>
    beside && z[k] - farZ[k] > BODY_STEP_MIN + BODY_UNDERLAP_OUTLINE_STEP * (1 - insideShare[k]) ? 1 : 0,
  );
  const faded = blurTwice(hidden, width, height, reach(BODY_UNDERLAP_FADE));
  return {
    share: hidden.map((inside, k) => inside * smooth(2 * faded[k] - 0.6)),
    z: farZ.map((far, k) => Math.min(far, z[k] - BODY_UNDERLAP_GAP)),
    color: pushPull(color, visibleBody, width, height, 3),
  };
}

function fillColor(
  color: Float32Array,
  person: Float32Array,
  width: number,
  height: number,
  radius: number,
): Float32Array {
  const weight = blurTwice(person, width, height, radius);
  const fill = color.slice();
  for (let c = 0; c < 3; c++) {
    const channel = blurTwice(
      person.map((inside, k) => inside * color[3 * k + c]),
      width,
      height,
      radius,
    );
    for (let k = 0; k < person.length; k++) if (person[k]) fill[3 * k + c] = channel[k] / weight[k];
  }
  return fill;
}

function withoutSmallParts(mask: Float32Array, width: number, height: number, radius: number): Float32Array {
  return rangeFilter(rangeFilter(mask, width, height, radius).min, width, height, radius).max;
}

function wallWeight(
  covered: Float32Array,
  things: Float32Array,
  width: number,
  height: number,
  radius: number,
): Float32Array {
  const uncovered = covered.map(value => 1 - value);
  const openWall = withoutSmallParts(uncovered, width, height, radius);
  const largeThings = withoutSmallParts(things, width, height, radius);
  return uncovered.map((visible, k) =>
    openWall[k] && largeThings[k] >= things[k] ? visible : visible * BACKDROP_ISLAND_WEIGHT,
  );
}

function medianWithin(values: Float32Array, mask: Float32Array): number {
  const samples: number[] = [];
  for (let k = 0; k < values.length; k += 5) if (mask[k]) samples.push(values[k]);
  samples.sort((a, b) => a - b);
  return samples.length ? samples[samples.length >> 1] : 0;
}

export function depthLayers(
  pixels: Uint8ClampedArray,
  depth: Float32Array,
  width: number,
  height: number,
  geo: FrameGeo | null = null,
  radiusScale = 1,
  matte: Float32Array | null = null,
): DepthLayers {
  const count = width * height;
  const reach = (radius: number) => Math.max(1, Math.round(radius * radiusScale));
  const color = new Float32Array(count * 3);
  const raw = new Float32Array(count);
  for (let k = 0; k < count; k++) {
    raw[k] = depth[k];
    color[3 * k] = pixels[4 * k];
    color[3 * k + 1] = pixels[4 * k + 1];
    color[3 * k + 2] = pixels[4 * k + 2];
  }
  const person = matte && personMask(matte);
  const smoothed = smoothWithinSurfaces(snapEdges(raw, color, width, height, reach(4)), width, height);
  const cleaned = person ? detachPerson(smoothed, person, width, height, reach(PERSON_EDGE_BAND)) : smoothed;
  const threshold = splitDepth(cleaned);
  const foreground = new Float32Array(count);
  const subject = new Float32Array(count);
  const subjectHistogram = new Float64Array(256);
  const backgroundHistogram = new Float64Array(256);
  for (let k = 0; k < count; k++) {
    const share = person?.[k] ? 1 : smooth((cleaned[k] - threshold + 0.06) / 0.06);
    foreground[k] = share;
    subject[k] = share > 0.5 ? 1 : 0;
    (share > 0.5 ? subjectHistogram : backgroundHistogram)[Math.round(clamp(cleaned[k], 0, 1) * 255)]++;
  }
  const real = geo ? geoDepth(cleaned, person ?? foreground, count, geo, threshold) : null;
  const z = real ? real.z : relief(cleaned, foreground, threshold, subjectHistogram, backgroundHistogram);
  const thinCaps = real ? [0.1, 0.15] : [0.03, 0.03];
  const stepCaps = real ? [0.2, 0.35] : [0.04, 0.04];
  const things = person ? subject.map((value, k) => value * (1 - person[k])) : subject;
  capThin(z, k => things[k] === 1, width, height, reach(16), thinCaps[0]);
  capThin(z, k => subject[k] === 0, width, height, reach(16), thinCaps[1]);
  softenSteps(z, k => things[k] === 1, width, height, reach(14), stepCaps[0]);
  softenSteps(z, k => subject[k] === 0, width, height, reach(14), stepCaps[1]);
  if (real) steadyOutline(z, things, width, height, reach(PERSON_OUTLINE_BLUR));
  let volume = real ? thingVolume(z, things, width, height, real.body, reach) : null;
  let underlap: BodyUnderlap | null = null;
  if (person && real) {
    capThin(z, k => person[k] === 1, width, height, reach(16), thinCaps[0]);
    softenSteps(z, k => person[k] === 1, width, height, reach(14), stepCaps[0]);
    steadyOutline(z, person, width, height, reach(PERSON_OUTLINE_BLUR));
    const round = roundBody(person, width, height, reach);
    const middle = medianWithin(round, person);
    for (let k = 0; k < count; k++) if (person[k]) z[k] += PERSON_ROUNDNESS * (round[k] - middle);
    volume = volume && volume.map((value, k) => (person[k] ? BODY_THICKNESS * round[k] : value));
    underlap = bodyUnderlap(z, color, person, width, height, reach);
  }
  const front = person ?? subject;
  const dilated = rangeFilter(subject, width, height, 2).max;
  const dilatedFront = person ? rangeFilter(person, width, height, 2).max : dilated;
  const ring = new Uint8Array(count);
  const plateWeight = new Float32Array(count);
  const plateSource = new Float32Array(count * 4);
  for (let k = 0; k < count; k++) {
    ring[k] = (dilated[k] > 0 && !subject[k]) || (dilatedFront[k] > 0 && !front[k]) ? 1 : 0;
    plateWeight[k] = dilated[k] > 0 ? 0 : 1;
    plateSource[4 * k] = color[3 * k];
    plateSource[4 * k + 1] = color[3 * k + 1];
    plateSource[4 * k + 2] = color[3 * k + 2];
    plateSource[4 * k + 3] = z[k];
  }
  const plate = pushPull(plateSource, plateWeight, width, height, 4);
  if (person) {
    const wall = wallWeight(dilatedFront, things, width, height, reach(BACKDROP_ISLAND_RADIUS));
    const backdropColor = pushPull(color, wall, width, height, 3, PERSON_BACKDROP_COVERAGE);
    const backdropZ = pushPull(z, wall, width, height, 1);
    for (let k = 0; k < count; k++) {
      if (!subject[k]) z[k] = backdropZ[k];
      if (!dilatedFront[k]) continue;
      for (let c = 0; c < 3; c++) plate[4 * k + c] = backdropColor[3 * k + c];
      plate[4 * k + 3] = backdropZ[k];
    }
  }
  const subjectCore = rangeFilter(subject, width, height, 1).min;
  const subjectWeight = new Float32Array(count);
  const backgroundWeight = new Float32Array(count);
  for (let k = 0; k < count; k++) {
    subjectWeight[k] = subjectCore[k] + EDGE_COLOR_SELF_WEIGHT * subject[k];
    backgroundWeight[k] = plateWeight[k] + EDGE_COLOR_SELF_WEIGHT * (1 - subject[k]);
  }
  const subjectColor = layerBlur121(color, subjectWeight, width, height);
  const backgroundColor = layerBlur121(color, backgroundWeight, width, height);
  const layerColor = new Float32Array(count * 3);
  for (let k = 0; k < count; k++) {
    const interior = subject[k] ? subjectCore[k] : plateWeight[k];
    const source = interior ? color : subject[k] ? subjectColor : backgroundColor;
    for (let c = 0; c < 3; c++) layerColor[3 * k + c] = source[3 * k + c];
  }
  const maskWidth = Math.ceil(width / 3);
  const maskHeight = Math.ceil(height / 3);
  const coarse = new Float32Array(maskWidth * maskHeight);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      coarse[Math.floor(y / 3) * maskWidth + Math.floor(x / 3)] += subject[y * width + x] / 9;
  const blurred = blur121(coarse, maskWidth, maskHeight, 1);
  const mask = new Uint8Array(maskWidth * maskHeight);
  for (let k = 0; k < blurred.length; k++) mask[k] = Math.round(clamp(blurred[k], 0, 1) * 255);
  const outline: number[] = [];
  for (let y = 3; y < height - 3; y += 2)
    for (let x = 3; x < width - 3; x += 2) {
      const k = y * width + x;
      if (subject[k] && (!subject[k - 3] || !subject[k + 3] || !subject[k - 3 * width] || !subject[k + 3 * width]))
        outline.push(z[k]);
    }
  outline.sort((a, b) => a - b);
  const outlineQuantile = (share: number) => (outline.length ? outline[Math.floor(share * (outline.length - 1))] : 0);
  return {
    threshold,
    foreground,
    z,
    ring,
    plate,
    color: layerColor,
    fill: person ? fillColor(layerColor, person, width, height, reach(PERSON_FILL_BLUR)) : layerColor,
    detail: detailField(color, subject, width, height),
    mask,
    maskWidth,
    maskHeight,
    occlusionDepths: [outlineQuantile(0.35), outlineQuantile(0.65)],
    volume,
    underlap,
    realScale: real !== null,
  };
}
