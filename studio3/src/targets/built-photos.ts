import { BUILT_PHOTOS, MAX_PARTICLES } from '../constants.ts';
import type { TargetData } from '../engine/engine.ts';
import type { MediaItem } from '../model/types.ts';
import { fetchFile } from '../server/request.ts';
import { photoFiles } from './depth-layers.ts';

type StoredShape = Pick<TargetData, 'gain' | 'maskW' | 'maskH' | 'zs' | 'fp' | 'thicknessShare'>;

const thisBuild = BUILT_PHOTOS.cachePrefix + new URL(import.meta.url).pathname;

async function fileVersion(url: string): Promise<string> {
  const response = await fetchFile(url, { method: 'HEAD' });
  return response.ok ? `${url} ${response.headers.get('ETag')}` : `${url} missing`;
}

export async function photoKey(photo: MediaItem): Promise<string> {
  const versions = await Promise.all(photoFiles(photo).map(fileVersion));
  return BUILT_PHOTOS.address + encodeURIComponent([...versions, photo.fx, photo.fy].join('\n'));
}

export async function storedPhoto(key: string): Promise<TargetData | null> {
  const response = await (await caches.open(thisBuild)).match(key);
  if (!response) return null;
  const shape = JSON.parse(response.headers.get(BUILT_PHOTOS.shapeHeader) ?? '{}') as StoredShape;
  const buffer = await response.arrayBuffer();
  const pos = new Float32Array(buffer, 0, MAX_PARTICLES * 4);
  const col = new Uint8ClampedArray(buffer, pos.byteLength, MAX_PARTICLES * 4);
  const mask = new Uint8Array(buffer, pos.byteLength + col.byteLength);
  return { ...shape, pos, col, mask: mask.length ? mask : undefined, video: null };
}

async function dropOtherBuilds() {
  const names = await caches.keys();
  const outdated = names.filter(name => name.startsWith(BUILT_PHOTOS.cachePrefix) && name !== thisBuild);
  await Promise.all(outdated.map(name => caches.delete(name)));
}

export async function storePhoto(key: string, target: TargetData): Promise<void> {
  const { pos, col, mask, gain, maskW, maskH, zs, fp, thicknessShare } = target;
  const shape: StoredShape = { gain, maskW, maskH, zs, fp, thicknessShare };
  const parts = [pos, col, mask ?? new Uint8Array(0)].map(part => part.slice());
  const headers = { [BUILT_PHOTOS.shapeHeader]: JSON.stringify(shape) };
  const response = new Response(new Blob(parts), { headers });
  await dropOtherBuilds();
  const cache = await caches.open(thisBuild);
  await cache.put(key, response);
  const oldestFirst = await cache.keys();
  const surplus = oldestFirst.slice(0, Math.max(0, oldestFirst.length - BUILT_PHOTOS.keep));
  await Promise.all(surplus.map(entry => cache.delete(entry)));
}
