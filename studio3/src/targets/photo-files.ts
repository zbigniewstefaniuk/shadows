import { clamp } from '../model/song.ts';
import type { MediaItem } from '../model/types.ts';
import { BITMAP_OPTIONS, GEO_PRIOR_FOV_DEGREES, GEO_PRIOR_SHIFT } from '../constants.ts';
import { fetchFile } from '../server/request.ts';

export interface DepthGeo {
  shift: number;
  focalPixels: number;
  metresScale: number;
  measured: boolean;
}

type MapReader = (pixels: Uint8ClampedArray, offset: number) => number;

const PACKED_VALUE: MapReader = (pixels, offset) => (pixels[offset] * 256 + pixels[offset + 1]) / 65535;
export const RED_SHARE: MapReader = (pixels, offset) => pixels[offset] / 255;
export const GREEN_SHARE: MapReader = (pixels, offset) => pixels[offset + 1] / 255;

export interface LoadedDepth {
  bitmap: ImageBitmap;
  packed: boolean;
  geo: DepthGeo | null;
  person: ImageBitmap | null;
  labels: ImageBitmap | null;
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
  return {
    small: depth,
    large: base + '_depthL.png',
    geo: base + '_geo.json',
    person: base + '_person.png',
    labels: base + '_labels.png',
  };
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
      const [person, labels] = await Promise.all([fetchBitmap(files.person), fetchBitmap(files.labels)]);
      return { bitmap, packed: true, geo, person, labels };
    }
  }
  const small = await fetchBitmap(files.small);
  if (small) return { bitmap: small, packed: false, geo: null, person: null, labels: null };
  const large = await fetchBitmap(files.large);
  if (large) return { bitmap: large, packed: true, geo: null, person: null, labels: null };
  throw new Error('could not load the depth map for ' + media.id);
}

export const coverDepth = (depth: LoadedDepth, width: number, height: number, focusX?: number, focusY?: number) =>
  coverMap(depth.bitmap, depth.packed ? PACKED_VALUE : RED_SHARE, width, height, focusX, focusY);

export function coverMap(
  bitmap: ImageBitmap,
  read: MapReader,
  width: number,
  height: number,
  focusX = 0.5,
  focusY = 0.5,
): Float32Array {
  const sourceWidth = bitmap.width;
  const sourceHeight = bitmap.height;
  const context = new OffscreenCanvas(sourceWidth, sourceHeight).getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('no 2d canvas');
  context.drawImage(bitmap, 0, 0);
  const pixels = context.getImageData(0, 0, sourceWidth, sourceHeight).data;
  const source = new Float32Array(sourceWidth * sourceHeight);
  for (let k = 0; k < sourceWidth * sourceHeight; k++) source[k] = read(pixels, 4 * k);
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
