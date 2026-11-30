import { clamp } from '../model/song.ts';
import { type TargetData } from '../engine/engine.ts';
import { DUST_SIZE, MAX_PARTICLES, R2_STEP_U, R2_STEP_V } from '../constants.ts';

export type PixelSource = HTMLImageElement | ImageBitmap;

export const r2u = (index: number): number => (0.5 + R2_STEP_U * index) % 1;

export const r2v = (index: number): number => (0.5 + R2_STEP_V * index) % 1;

export function hash01(seed: number): number {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.addEventListener('load', () => resolve(image), { once: true });
    image.addEventListener('error', () => reject(new Error('could not load ' + src)), { once: true });
    image.src = src;
  });
}

export async function loadBitmap(src: string): Promise<ImageBitmap> {
  const response = await fetch(src);
  if (!response.ok) throw new Error('could not load ' + src);
  return createImageBitmap(await response.blob());
}

export function coverPixels(
  source: PixelSource,
  width: number,
  height: number,
  focusX = 0.5,
  focusY = 0.5,
): Uint8ClampedArray {
  const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('no 2d canvas');
  const scale = Math.max(width / source.width, height / source.height);
  const drawWidth = source.width * scale;
  const drawHeight = source.height * scale;
  context.drawImage(
    source,
    clamp(width / 2 - focusX * drawWidth, width - drawWidth, 0),
    clamp(height / 2 - focusY * drawHeight, height - drawHeight, 0),
    drawWidth,
    drawHeight,
  );
  return context.getImageData(0, 0, width, height).data;
}

export function newTarget(): TargetData {
  return {
    pos: new Float32Array(MAX_PARTICLES * 4),
    col: new Uint8ClampedArray(MAX_PARTICLES * 4),
    gain: 1,
    video: null,
  };
}

interface Particle {
  x: number;
  y: number;
  z: number;
  w: number;
  r: number;
  g: number;
  b: number;
  size: number;
}

export function setParticle(target: TargetData, index: number, particle: Particle): void {
  const offset = 4 * index;
  target.pos[offset] = particle.x;
  target.pos[offset + 1] = particle.y;
  target.pos[offset + 2] = particle.z;
  target.pos[offset + 3] = particle.w;
  target.col[offset] = particle.r;
  target.col[offset + 1] = particle.g;
  target.col[offset + 2] = particle.b;
  target.col[offset + 3] = particle.size;
}

export function dust(
  target: TargetData,
  index: number,
  innerRadius: number,
  outerRadius: number,
  brightness: number,
): void {
  const angle = hash01(index * 1.7) * 6.2832;
  const cosine = hash01(index * 2.3) * 2 - 1;
  const sine = Math.sqrt(1 - cosine * cosine);
  const radius = innerRadius + (outerRadius - innerRadius) * Math.pow(hash01(index * 3.1), 0.7);
  const value = brightness * (0.45 + 0.55 * hash01(index * 5.3));
  const red = hash01(index * 4.7) > 0.95;
  setParticle(target, index, {
    x: Math.cos(angle) * sine * radius,
    y: cosine * radius * 0.6,
    z: Math.sin(angle) * sine * radius,
    w: 1,
    r: red ? value * 255 : value * 205,
    g: red ? value * 40 : value * 210,
    b: red ? value * 55 : value * 225,
    size: DUST_SIZE,
  });
}

interface InverseCdf {
  rows: Float64Array;
  columns: Float32Array;
  width: number;
  height: number;
}

export function buildInverseCdf(density: Float32Array | Float64Array, width: number, height: number): InverseCdf {
  const rows = new Float64Array(height + 1);
  const columns = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const offset = y * width;
    let sum = 0;
    for (let x = 0; x < width; x++) {
      sum += density[offset + x] ?? 0;
      columns[offset + x] = sum;
    }
    for (let x = 0; x < width; x++) columns[offset + x] = (columns[offset + x] ?? 0) / (sum || 1);
    rows[y + 1] = (rows[y] ?? 0) + sum;
  }
  const total = rows[height] ?? 1;
  for (let y = 1; y <= height; y++) rows[y] = (rows[y] ?? 0) / total;
  return { rows, columns, width, height };
}

interface SamplePoint {
  column: number;
  row: number;
  fractionX: number;
  fractionY: number;
}

export function sampleInverseCdf(cdf: InverseCdf, index: number): SamplePoint {
  const a = r2v(index);
  const b = r2u(index);
  let low = 0;
  let high = cdf.height - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((cdf.rows[middle + 1] ?? 0) < a) low = middle + 1;
    else high = middle;
  }
  const row = low;
  const offset = row * cdf.width;
  const rowStart = cdf.rows[row] ?? 0;
  const fractionY = clamp((a - rowStart) / Math.max(1e-12, (cdf.rows[row + 1] ?? 0) - rowStart), 0, 1);
  let left = 0;
  let right = cdf.width - 1;
  while (left < right) {
    const middle = (left + right) >> 1;
    if ((cdf.columns[offset + middle] ?? 0) < b) left = middle + 1;
    else right = middle;
  }
  const column = left;
  const before = column ? (cdf.columns[offset + column - 1] ?? 0) : 0;
  const fractionX = clamp((b - before) / Math.max(1e-9, (cdf.columns[offset + column] ?? 0) - before), 0, 1);
  return { column, row, fractionX, fractionY };
}
