export interface Grid {
  readonly width: number;
  readonly height: number;
}

interface Window {
  readonly from: number;
  readonly to: number;
}

export function rowMin(source: Float32Array, { width, height }: Grid, { from, to }: Window): Float32Array {
  const span = to - from + 1;
  const padded = width + span - 1;
  const values = new Float32Array(padded).fill(Infinity);
  const ahead = new Float32Array(padded);
  const behind = new Float32Array(padded);
  const out = new Float32Array(width * height);
  const kept = { start: Math.max(0, from), end: Math.min(width, width + to) };
  for (let y = 0; y < height; y++) {
    const row = y * width;
    values.set(source.subarray(row + kept.start, row + kept.end), kept.start - from);
    for (let start = 0; start < padded; start += span) {
      const end = Math.min(padded, start + span);
      let lowest = Infinity;
      for (let i = start; i < end; i++) {
        lowest = Math.min(lowest, values[i]);
        behind[i] = lowest;
      }
      lowest = Infinity;
      for (let i = end - 1; i >= start; i--) {
        lowest = Math.min(lowest, values[i]);
        ahead[i] = lowest;
      }
    }
    for (let x = 0; x < width; x++) out[row + x] = Math.min(ahead[x], behind[x + span - 1]);
  }
  return out;
}

export function columnMin(source: Float32Array, { width, height }: Grid, { from, to }: Window): Float32Array {
  const span = to - from + 1;
  const padded = height + span - 1;
  const behind = new Float32Array(padded * width).fill(Infinity);
  const ends = { start: Math.max(0, from), end: Math.min(height, height + to) };
  behind.set(source.subarray(ends.start * width, ends.end * width), (ends.start - from) * width);
  const ahead = behind.slice();
  for (let i = 1; i < padded; i++) {
    if (i % span === 0) continue;
    const row = i * width;
    for (let x = row; x < row + width; x++) behind[x] = Math.min(behind[x], behind[x - width]);
  }
  for (let i = padded - 2; i >= 0; i--) {
    if ((i + 1) % span === 0) continue;
    const row = i * width;
    for (let x = row; x < row + width; x++) ahead[x] = Math.min(ahead[x], ahead[x + width]);
  }
  const out = new Float32Array(width * height);
  const reach = (span - 1) * width;
  for (let k = 0; k < out.length; k++) out[k] = Math.min(ahead[k], behind[k + reach]);
  return out;
}
