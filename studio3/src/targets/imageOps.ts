import { clamp } from '../model/song.ts';

type Membership = (index: number) => boolean;

export function blur121(source: Float32Array, width: number, height: number, channels: number): Float32Array {
  const temp = new Float32Array(source.length);
  const out = new Float32Array(source.length);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const center = (y * width + x) * channels;
      const left = (y * width + Math.max(0, x - 1)) * channels;
      const right = (y * width + Math.min(width - 1, x + 1)) * channels;
      for (let c = 0; c < channels; c++)
        temp[center + c] = (source[left + c] + 2 * source[center + c] + source[right + c]) * 0.25;
    }
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const center = (y * width + x) * channels;
      const up = (Math.max(0, y - 1) * width + x) * channels;
      const down = (Math.min(height - 1, y + 1) * width + x) * channels;
      for (let c = 0; c < channels; c++)
        out[center + c] = (temp[up + c] + 2 * temp[center + c] + temp[down + c]) * 0.25;
    }
  return out;
}

export function layerBlur121(color: Float32Array, weight: Float32Array, width: number, height: number): Float32Array {
  const count = width * height;
  const weighted = new Float32Array(count * 3);
  for (let k = 0; k < count; k++) for (let c = 0; c < 3; c++) weighted[3 * k + c] = color[3 * k + c] * weight[k];
  const blurredColor = blur121(weighted, width, height, 3);
  const blurredWeight = blur121(weight, width, height, 1);
  for (let k = 0; k < count; k++)
    for (let c = 0; c < 3; c++) blurredColor[3 * k + c] /= Math.max(blurredWeight[k], 1e-6);
  return blurredColor;
}

export function boxBlur(source: Float32Array, width: number, height: number, radius: number): Float32Array {
  const count = width * height;
  const temp = new Float32Array(count);
  const out = new Float32Array(count);
  const span = 2 * radius + 1;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let sum = 0;
    for (let x = -radius; x <= radius; x++) sum += source[row + clamp(x, 0, width - 1)];
    for (let x = 0; x < width; x++) {
      temp[row + x] = sum / span;
      sum += source[row + Math.min(width - 1, x + radius + 1)] - source[row + Math.max(0, x - radius)];
    }
  }
  const sums = new Float64Array(width);
  for (let y = -radius; y <= radius; y++) {
    const row = clamp(y, 0, height - 1) * width;
    for (let x = 0; x < width; x++) sums[x] += temp[row + x];
  }
  for (let y = 0; y < height; y++) {
    const row = y * width;
    const entering = Math.min(height - 1, y + radius + 1) * width;
    const leaving = Math.max(0, y - radius) * width;
    for (let x = 0; x < width; x++) {
      out[row + x] = sums[x] / span;
      sums[x] += temp[entering + x] - temp[leaving + x];
    }
  }
  return out;
}

export function softenSteps(
  z: Float32Array,
  member: Membership,
  width: number,
  height: number,
  radius: number,
  cap: number,
): void {
  const count = width * height;
  const values = new Float32Array(count);
  const weights = new Float32Array(count);
  for (let k = 0; k < count; k++)
    if (member(k)) {
      values[k] = z[k];
      weights[k] = 1;
    }
  let blurredValues: Float32Array = values;
  let blurredWeights: Float32Array = weights;
  for (let pass = 0; pass < 3; pass++) {
    blurredValues = boxBlur(blurredValues, width, height, radius);
    blurredWeights = boxBlur(blurredWeights, width, height, radius);
  }
  for (let k = 0; k < count; k++)
    if (weights[k] && blurredWeights[k] > 0.05) {
      const base = blurredValues[k] / blurredWeights[k];
      const excess = z[k] - base;
      z[k] = base + cap * Math.tanh(excess / cap);
    }
}

function directionalMin(
  source: Float32Array,
  width: number,
  height: number,
  radius: number,
  dx: number,
  dy: number,
): Float32Array {
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      if (source[y * width + x] > 5) continue;
      let minimum = 9;
      for (let step = 1; step <= radius; step++) {
        const xx = x + dx * step;
        const yy = y + dy * step;
        if (xx < 0 || xx >= width || yy < 0 || yy >= height) break;
        const value = source[yy * width + xx];
        if (value < minimum) minimum = value;
      }
      out[y * width + x] = minimum;
    }
  return out;
}

export function capThin(
  z: Float32Array,
  member: Membership,
  width: number,
  height: number,
  reach: number,
  cap: number,
): number {
  const count = width * height;
  const values = new Float32Array(count);
  let moved = 0;
  for (let k = 0; k < count; k++) values[k] = member(k) ? z[k] : 9;
  const left = directionalMin(values, width, height, reach, -1, 0);
  const right = directionalMin(values, width, height, reach, 1, 0);
  const up = directionalMin(values, width, height, reach, 0, -1);
  const down = directionalMin(values, width, height, reach, 0, 1);
  for (let k = 0; k < count; k++) {
    if (values[k] > 5) continue;
    const horizontal = left[k] < 5 && right[k] < 5 ? Math.max(left[k], right[k]) : 9;
    const vertical = up[k] < 5 && down[k] < 5 ? Math.max(up[k], down[k]) : 9;
    const base = Math.min(horizontal, vertical);
    const excess = z[k] - base;
    if (base < 5 && excess > 0) {
      const capped = base + cap * Math.tanh(excess / cap);
      if (z[k] - capped > 0.01) moved++;
      z[k] = capped;
    }
  }
  return moved;
}

interface Range {
  min: Float32Array;
  max: Float32Array;
}

export function rangeFilter(source: Float32Array, width: number, height: number, radius: number): Range {
  const count = width * height;
  const rowMin = new Float32Array(count);
  const rowMax = new Float32Array(count);
  const min = new Float32Array(count).fill(2);
  const max = new Float32Array(count).fill(-2);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      let low = 2;
      let high = -2;
      for (let j = Math.max(0, x - radius), end = Math.min(width - 1, x + radius); j <= end; j++) {
        const value = source[y * width + j];
        if (value < low) low = value;
        if (value > high) high = value;
      }
      rowMin[y * width + x] = low;
      rowMax[y * width + x] = high;
    }
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let j = Math.max(0, y - radius), end = Math.min(height - 1, y + radius); j <= end; j++) {
      const near = j * width;
      for (let x = 0; x < width; x++) {
        if (rowMin[near + x] < min[row + x]) min[row + x] = rowMin[near + x];
        if (rowMax[near + x] > max[row + x]) max[row + x] = rowMax[near + x];
      }
    }
  }
  return { min, max };
}

interface PyramidLevel {
  values: Float32Array;
  weights: Float32Array;
  width: number;
  height: number;
}

export function pushPull(
  source: Float32Array,
  weight: Float32Array,
  width: number,
  height: number,
  channels: number,
  fullCoverage = 1,
): Float32Array {
  const levels: PyramidLevel[] = [
    { values: Float32Array.from(source), weights: Float32Array.from(weight), width, height },
  ];
  let top = levels[0];
  while (top.width > 1 || top.height > 1) {
    const nextWidth = Math.ceil(top.width / 2);
    const nextHeight = Math.ceil(top.height / 2);
    const values = new Float32Array(nextWidth * nextHeight * channels);
    const weights = new Float32Array(nextWidth * nextHeight);
    for (let y = 0; y < nextHeight; y++)
      for (let x = 0; x < nextWidth; x++) {
        const q = y * nextWidth + x;
        let weightSum = 0;
        for (let dy = 0; dy < 2; dy++)
          for (let dx = 0; dx < 2; dx++) {
            const sx = 2 * x + dx;
            const sy = 2 * y + dy;
            if (sx >= top.width || sy >= top.height) continue;
            const k = sy * top.width + sx;
            const a = top.weights[k];
            if (a <= 0) continue;
            weightSum += a;
            for (let c = 0; c < channels; c++) values[q * channels + c] += a * top.values[k * channels + c];
          }
        if (weightSum > 0) {
          for (let c = 0; c < channels; c++) values[q * channels + c] /= weightSum;
          weights[q] = Math.min(1, weightSum / fullCoverage);
        }
      }
    top = { values, weights, width: nextWidth, height: nextHeight };
    levels.push(top);
  }
  for (let level = levels.length - 2; level >= 0; level--) {
    const fine = levels[level];
    const coarse = levels[level + 1];
    for (let y = 0; y < fine.height; y++) {
      const cy = clamp((y + 0.5) / 2 - 0.5, 0, coarse.height - 1);
      const y0 = Math.floor(cy);
      const y1 = Math.min(coarse.height - 1, y0 + 1);
      const ty = cy - y0;
      for (let x = 0; x < fine.width; x++) {
        const k = y * fine.width + x;
        const a = fine.weights[k];
        if (a >= 1) continue;
        const cx = clamp((x + 0.5) / 2 - 0.5, 0, coarse.width - 1);
        const x0 = Math.floor(cx);
        const x1 = Math.min(coarse.width - 1, x0 + 1);
        const tx = cx - x0;
        const i00 = (y0 * coarse.width + x0) * channels;
        const i10 = (y0 * coarse.width + x1) * channels;
        const i01 = (y1 * coarse.width + x0) * channels;
        const i11 = (y1 * coarse.width + x1) * channels;
        for (let c = 0; c < channels; c++)
          fine.values[k * channels + c] =
            a * fine.values[k * channels + c] +
            (1 - a) *
              ((coarse.values[i00 + c] * (1 - tx) + coarse.values[i10 + c] * tx) * (1 - ty) +
                (coarse.values[i01 + c] * (1 - tx) + coarse.values[i11 + c] * tx) * ty);
        fine.weights[k] = 1;
      }
    }
  }
  return levels[0].values;
}

export function splitDepth(depth: Float32Array): number {
  const histogram = new Float64Array(256);
  for (let i = 0; i < depth.length; i += 3) histogram[Math.round(clamp(depth[i], 0, 1) * 255)]++;
  const prefix = new Float64Array(257);
  const moment = new Float64Array(257);
  for (let i = 0; i < 256; i++) {
    prefix[i + 1] = prefix[i] + histogram[i];
    moment[i + 1] = moment[i] + i * histogram[i];
  }
  const classScore = (a: number, b: number) => {
    const weight = prefix[b] - prefix[a];
    return weight > 0 ? (moment[b] - moment[a]) ** 2 / weight : 0;
  };
  let best = -1;
  let cut = 77;
  for (let a = 1; a < 255; a++) {
    const scoreA = classScore(0, a);
    for (let b = a + 1; b < 256; b++) {
      const score = scoreA + classScore(a, b) + classScore(b, 256);
      if (score > best) {
        best = score;
        cut = a;
      }
    }
  }
  const total = prefix[256];
  const smoothed = new Float64Array(256);
  for (let i = 0; i < 256; i++) {
    let sum = 0;
    let weightSum = 0;
    for (let j = -3; j <= 3; j++) {
      const q = i + j;
      if (q < 0 || q > 255) continue;
      const g = Math.exp((-j * j) / 4.5);
      sum += g * histogram[q];
      weightSum += g;
    }
    smoothed[i] = sum / weightSum;
  }
  const bandStart = Math.max(0, cut - 31);
  const band = prefix[cut] - prefix[bandStart];
  if (total > 0 && band / total > 0.04) {
    let valley = -1;
    let valleyMin = Infinity;
    for (let i = Math.max(21, cut - 52); i <= cut - 20; i++)
      if (smoothed[i] < valleyMin) {
        valleyMin = smoothed[i];
        valley = i;
      }
    if (valley > 0 && valleyMin < (0.3 * band) / (cut - bandStart)) cut = valley;
  }
  return clamp(cut / 255, 0.08, 0.72);
}

export function histogramPercentile(histogram: Float64Array, share: number): number {
  let total = 0;
  for (let i = 0; i < 256; i++) total += histogram[i];
  let accumulated = 0;
  for (let i = 0; i < 256; i++) {
    accumulated += histogram[i];
    if (total && accumulated >= share * total) return i / 255;
  }
  return 0.5;
}
