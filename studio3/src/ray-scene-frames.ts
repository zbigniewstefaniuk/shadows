import { create } from 'zustand';
import { RAY_PREVIEW } from './constants.ts';
import type { Compiled } from './model/derive.ts';
import { DUR } from './model/song.ts';
import type { MediaItem } from './model/types.ts';
import { isMelting, sceneFilmAt } from './ray-scene-film.ts';
import type { Film } from './ray-tracer/film/types.ts';

interface PreviewSize {
  readonly width: number;
  readonly height: number;
}

interface PlannedFrame extends PreviewSize {
  readonly film: Film;
  readonly time: number;
  readonly address: string;
}

interface NamedFilm {
  readonly film: Film;
  readonly folder: string;
}

interface Plan extends PreviewSize {
  readonly compiled: Compiled;
  readonly media: readonly MediaItem[];
  readonly project: string;
  readonly frames: readonly (PlannedFrame | null)[];
  readonly middleFrames: ReadonlyMap<string, PlannedFrame>;
  readonly wanted: ReadonlySet<string>;
}

interface Shelf {
  readonly project: string;
  readonly cache: Cache;
  readonly stored: Set<string>;
}

interface Readiness {
  readonly ready: number;
  readonly total: number;
}

export const usePreviewReadiness = create<Readiness>(() => ({ ready: 0, total: 0 }));

export const useScenePictures = create<Readonly<Record<string, string>>>(() => ({}));

const shownPictures = new Map<string, string>();
const loaded = new Map<string, ImageBitmap>();
const loading = new Set<string>();
let plan: Plan | null = null;
let finishedPlan: Plan | null = null;
let shelf: Shelf | null = null;
let openingShelf = false;

const frameIndexAt = (time: number): number => Math.round(time * RAY_PREVIEW.frameRate);
const addressOf = (url: string): string => new URL(url).pathname;

function fingerprint(text: string): string {
  let first = 0xdeadbeef;
  let second = 0x41c6ce57;
  for (const letter of text) {
    const code = letter.codePointAt(0) ?? 0;
    first = Math.imul(first ^ code, 2654435761);
    second = Math.imul(second ^ code, 1597334677);
  }
  return `${(first >>> 0).toString(36)}${(second >>> 0).toString(36)}`;
}

function previewSize({ w, h }: { readonly w: number; readonly h: number }): PreviewSize {
  const share = Math.min(1, RAY_PREVIEW.storedLongSide / Math.max(w, h));
  return { width: Math.round((w * share) / 2) * 2, height: Math.round((h * share) / 2) * 2 };
}

function makePlan(compiled: Compiled, media: readonly MediaItem[]): Plan {
  const size = previewSize(compiled.project.format);
  const films = new Map<string, NamedFilm | null>();
  const namedFilmAt = (time: number): NamedFilm | null => {
    const film = sceneFilmAt(compiled, media, time);
    return film && { film, folder: fingerprint(JSON.stringify([film, size, import.meta.url])) };
  };
  const filmOf = (time: number): NamedFilm | null => {
    const { id } = compiled.clipAt(time);
    const known = films.get(id);
    if (known && isMelting(known.film, time)) return namedFilmAt(time);
    if (known !== undefined) return known;
    const named = namedFilmAt(time);
    films.set(id, named);
    return named;
  };
  const frames = Array.from({ length: Math.floor(DUR * RAY_PREVIEW.frameRate) }, (_, index) => {
    const time = index / RAY_PREVIEW.frameRate;
    const named = filmOf(time);
    return named && { ...size, film: named.film, time, address: `/preview/${named.folder}/${index}` };
  });
  const middleFrames = new Map(
    compiled.clips.flatMap(({ id, t0, t1 }) => {
      const frame = frames[frameIndexAt((t0 + t1) / 2)];
      return frame ? [[id, frame] as const] : [];
    }),
  );
  const wanted = new Set(frames.flatMap(frame => (frame ? [frame.address] : [])));
  return { compiled, media, project: compiled.project.meta.id, frames, middleFrames, wanted, ...size };
}

function planFor(compiled: Compiled, media: readonly MediaItem[]): Plan {
  if (plan?.compiled !== compiled || plan.media !== media) {
    const former = plan?.project;
    plan = makePlan(compiled, media);
    if (former !== plan.project) forgetPictures();
    countReady();
  }
  return plan;
}

function countReady() {
  if (!plan || shelf?.project !== plan.project) return;
  const { stored } = shelf;
  let ready = 0;
  for (const address of plan.wanted) if (stored.has(address)) ready++;
  usePreviewReadiness.setState({ ready, total: plan.wanted.size });
  for (const [clip, { address }] of plan.middleFrames)
    if (stored.has(address) && shownPictures.get(clip) !== address) void showPicture(clip, address, shelf);
}

function forgetPictures() {
  for (const picture of Object.values(useScenePictures.getState())) URL.revokeObjectURL(picture);
  shownPictures.clear();
  useScenePictures.setState({}, true);
}

async function showPicture(clip: string, address: string, { cache }: Shelf) {
  shownPictures.set(clip, address);
  const response = await cache.match(address);
  if (!response) return;
  const picture = await createImageBitmap(await response.blob(), { resizeHeight: RAY_PREVIEW.clipPictureHeight });
  const canvas = new OffscreenCanvas(picture.width, picture.height);
  canvas.getContext('2d')?.drawImage(picture, 0, 0);
  picture.close();
  const url = URL.createObjectURL(await canvas.convertToBlob({ type: 'image/jpeg' }));
  if (shownPictures.get(clip) !== address) {
    URL.revokeObjectURL(url);
    return;
  }
  const former = useScenePictures.getState()[clip];
  useScenePictures.setState({ [clip]: url });
  if (former) URL.revokeObjectURL(former);
}

async function openShelf(project: string) {
  openingShelf = true;
  const cache = await caches.open(`${RAY_PREVIEW.storeName}-${project}`);
  const requests = await cache.keys();
  shelf = { project, cache, stored: new Set(requests.map(({ url }) => addressOf(url))) };
  openingShelf = false;
  countReady();
}

function shelfFor(project: string): Shelf | null {
  if (shelf?.project === project) return shelf;
  if (!openingShelf) void openShelf(project);
  return null;
}

async function load(address: string, { cache, stored }: Shelf) {
  if (loaded.has(address) || loading.has(address) || !stored.has(address)) return;
  loading.add(address);
  const response = await cache.match(address);
  if (response) loaded.set(address, await createImageBitmap(await response.blob()));
  else {
    stored.delete(address);
    finishedPlan = null;
  }
  loading.delete(address);
  for (const [old, picture] of loaded) {
    if (loaded.size <= RAY_PREVIEW.loadedFrames) break;
    picture.close();
    loaded.delete(old);
  }
}

export function storedPictureAt(compiled: Compiled, media: readonly MediaItem[], time: number): ImageBitmap | null {
  const { frames, project } = planFor(compiled, media);
  const index = frameIndexAt(time);
  const from = shelfFor(project);
  if (!from) return null;
  for (const frame of frames.slice(index, index + RAY_PREVIEW.framesAhead)) if (frame) void load(frame.address, from);
  const wanted = frames[index];
  return (wanted && loaded.get(wanted.address)) ?? null;
}

export function nextFrameToStore(compiled: Compiled, media: readonly MediaItem[], time: number): PlannedFrame | null {
  const current = planFor(compiled, media);
  const stored = shelfFor(current.project)?.stored;
  if (!stored || current === finishedPlan) return null;
  const { frames, middleFrames } = current;
  const isMissing = (frame: PlannedFrame | null) => frame !== null && !stored.has(frame.address);
  const from = frameIndexAt(time);
  return (
    [...middleFrames.values()].find(isMissing) ??
    frames.slice(from).find(isMissing) ??
    frames.slice(0, from).find(isMissing) ??
    null
  );
}

export async function storeFrame({ address }: PlannedFrame, picture: Promise<Blob>) {
  const target = shelf;
  if (!target) return;
  await target.cache.put(address, new Response(await picture));
  target.stored.add(address);
  countReady();
}

export async function dropOldFrames() {
  if (!plan || plan === finishedPlan || shelf?.project !== plan.project) return;
  finishedPlan = plan;
  const { wanted } = plan;
  const { cache, stored } = shelf;
  const old = [...stored].filter(address => !wanted.has(address));
  for (const address of old) stored.delete(address);
  await Promise.all(old.map(address => cache.delete(address)));
}

export const pictureOf = (canvas: HTMLCanvasElement): Promise<Blob> =>
  new Promise((resolve, reject) => {
    canvas.toBlob(
      blob => (blob ? resolve(blob) : reject(new Error('The preview picture could not be stored'))),
      'image/jpeg',
      RAY_PREVIEW.storedQuality,
    );
  });
