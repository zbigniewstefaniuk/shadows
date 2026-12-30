import { clamp } from '../model/song.ts';
import {
  DEPTH_REFERENCE_DISTANCE,
  GEO_FAR,
  GEO_NEAR,
  GEO_SUBJECT_GAIN_MAX,
  GEO_SUBJECT_Z,
  PERSON_MATTE_CUT,
  PERSON_SHARE_MIN,
} from '../constants.ts';
import { histogramPercentile, pushPull, rangeFilter } from './image-ops.ts';
import type { DepthGeo } from './photo-files.ts';

export function snapEdges(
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

export function smoothWithinSurfaces(depth: Float32Array, width: number, height: number): Float32Array {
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

export function personMask(matte: Float32Array): Float32Array | null {
  const mask = matte.map(value => (value > PERSON_MATTE_CUT ? 1 : 0));
  const share = mask.reduce((sum, inside) => sum + inside, 0) / mask.length;
  return share < PERSON_SHARE_MIN ? null : mask;
}

export function detachPerson(
  depth: Float32Array,
  person: Float32Array,
  hairiness: Float32Array | null,
  width: number,
  height: number,
  band: number,
): Float32Array {
  const around = rangeFilter(person, width, height, band);
  const outside = around.max.map((value, k) => (value || (hairiness?.[k] ?? 0) > 0.5 ? 0 : 1));
  const insideDepth = pushPull(depth, around.min, width, height, 1);
  const outsideDepth = pushPull(depth, outside, width, height, 1);
  return depth.map((value, k) => {
    if (person[k]) return around.min[k] ? value : insideDepth[k];
    return outside[k] ? value : outsideDepth[k];
  });
}

export interface FrameGeo extends DepthGeo {
  halfHeightTan: number;
}

interface GeoDepth {
  z: Float32Array;
  gain: number;
  body: number;
}

export function geoDepth(depth: Float32Array, anchor: Float32Array, geo: FrameGeo, threshold: number): GeoDepth {
  const { shift } = geo;
  const count = depth.length;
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

export function relief(depth: Float32Array, foreground: Float32Array, threshold: number): Float32Array {
  const subjectHistogram = new Float64Array(256);
  const backgroundHistogram = new Float64Array(256);
  for (let k = 0; k < depth.length; k++)
    (foreground[k] > 0.5 ? subjectHistogram : backgroundHistogram)[Math.round(clamp(depth[k], 0, 1) * 255)]++;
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
