import { clamp } from '../model/song.ts';
import {
  DETAIL_CEILING_PERCENTILE,
  EDGE_COLOR_SELF_WEIGHT,
  OUTLINE_DEPTH_SHARES,
  OUTLINE_MASK_CELL,
  SILHOUETTE_DETAIL_BAND,
  SILHOUETTE_DETAIL_WEIGHT,
} from '../constants.ts';
import { blur121, blurTwice, layerBlur121, rangeFilter } from './image-ops.ts';

export interface OutlineMask {
  mask: Uint8Array;
  maskWidth: number;
  maskHeight: number;
}

export function detailField(color: Float32Array, subject: Float32Array, width: number, height: number): Float32Array {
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
    detail[k] = Math.max(
      clamp(spread[k] / ceiling, 0, 1),
      SILHOUETTE_DETAIL_WEIGHT * (silhouette.max[k] - silhouette.min[k]),
    );
  return detail;
}

export function fillColor(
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

export function unmixedColors(
  color: Float32Array,
  subject: Float32Array,
  uncovered: Float32Array,
  width: number,
  height: number,
): Float32Array {
  const core = rangeFilter(subject, width, height, 1).min;
  const subjectWeight = core.map((inside, k) => inside + EDGE_COLOR_SELF_WEIGHT * subject[k]);
  const backgroundWeight = uncovered.map((open, k) => open + EDGE_COLOR_SELF_WEIGHT * (1 - subject[k]));
  const subjectColor = layerBlur121(color, subjectWeight, width, height);
  const backgroundColor = layerBlur121(color, backgroundWeight, width, height);
  const unmixed = new Float32Array(color.length);
  for (let k = 0; k < subject.length; k++) {
    const interior = subject[k] ? core[k] : uncovered[k];
    const source = interior ? color : subject[k] ? subjectColor : backgroundColor;
    for (let c = 0; c < 3; c++) unmixed[3 * k + c] = source[3 * k + c];
  }
  return unmixed;
}

export function outlineMask(subject: Float32Array, width: number, height: number): OutlineMask {
  const cell = OUTLINE_MASK_CELL;
  const maskWidth = Math.ceil(width / cell);
  const maskHeight = Math.ceil(height / cell);
  const coarse = new Float32Array(maskWidth * maskHeight);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      coarse[Math.floor(y / cell) * maskWidth + Math.floor(x / cell)] += subject[y * width + x] / cell ** 2;
  const soft = blur121(coarse, maskWidth, maskHeight, 1);
  const mask = Uint8Array.from(soft, share => Math.round(clamp(share, 0, 1) * 255));
  return { mask, maskWidth, maskHeight };
}

export function outlineDepths(z: Float32Array, subject: Float32Array, width: number, height: number): number[] {
  const reach = OUTLINE_MASK_CELL;
  const outline: number[] = [];
  for (let y = reach; y < height - reach; y += 2)
    for (let x = reach; x < width - reach; x += 2) {
      const k = y * width + x;
      const inside =
        subject[k - reach] && subject[k + reach] && subject[k - reach * width] && subject[k + reach * width];
      if (subject[k] && !inside) outline.push(z[k]);
    }
  outline.sort((a, b) => a - b);
  return OUTLINE_DEPTH_SHARES.map(share => (outline.length ? outline[Math.floor(share * (outline.length - 1))] : 0));
}
