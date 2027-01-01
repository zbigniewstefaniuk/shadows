import { create } from 'zustand';
import { RAY_PREVIEW, RAY_TRACER } from './constants.ts';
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
  readonly clip: string;
  readonly time: number;
  readonly address: string;
}

interface NamedFilm {
  readonly film: Film;
  readonly folder: string;
}

interface Plan {
  readonly compiled: Compiled;
  readonly media: readonly MediaItem[];
  readonly project: string;
  readonly frameCount: number;
  readonly frameAt: (index: number) => PlannedFrame | null;
}

interface ShownPicture {
  readonly address: string;
  readonly sources: string;
}

interface FilmPlan {
  readonly plan: Plan;
  readonly frames: readonly (PlannedFrame | null)[];
  readonly middleFrames: ReadonlyMap<string, PlannedFrame>;
  readonly wanted: ReadonlySet<string>;
}

interface Shelf {
  readonly project: string;
  readonly cache: Cache;
  readonly stored: Set<string>;
}

interface Search {
  readonly compiled: Compiled;
  readonly media: readonly MediaItem[];
  readonly time: number;
  readonly skipped: ReadonlySet<string>;
  readonly isReady: (film: Film) => boolean;
}

interface ReadyPart {
  readonly from: number;
  readonly to: number;
}

interface Readiness {
  readonly ready: number;
  readonly total: number;
  readonly parts: readonly ReadyPart[];
}

export const usePreviewReadiness = create<Readiness>(() => ({ ready: 0, total: 0, parts: [] }));

export const useScenePictures = create<Readonly<Record<string, string>>>(() => ({}));

const shownPictures = new Map<string, ShownPicture>();
const loaded = new Map<string, ImageBitmap>();
const loading = new Set<string>();
let plan: Plan | null = null;
let filmPlan: FilmPlan | null = null;
let finishedPlan: FilmPlan | null = null;
let shelf: Shelf | null = null;
let openingShelf = false;

const frameIndexAt = (time: number): number => Math.round(time * RAY_PREVIEW.frameRate);
const addressOf = (url: string): string => new URL(url).pathname;

function sourcesOf({ shot }: Film): string {
  const cuts = [shot.clip, shot.left, shot.right].flatMap(cut => (cut ? [cut.name] : []));
  return [shot.world, ...new Set(cuts)].join(' ');
}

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

const drawnWith = fingerprint(JSON.stringify([SCENE_CODE, RAY_TRACER, RAY_PREVIEW.storedSamples]));

function previewSize({ w, h }: { readonly w: number; readonly h: number }): PreviewSize {
  const share = Math.min(1, RAY_PREVIEW.storedLongSide / Math.max(w, h));
  return { width: Math.round((w * share) / 2) * 2, height: Math.round((h * share) / 2) * 2 };
}

function makePlan(compiled: Compiled, media: readonly MediaItem[]): Plan {
  const size = previewSize(compiled.project.format);
  const frameCount = Math.floor(DUR * RAY_PREVIEW.frameRate);
  const films = new Map<string, NamedFilm | null>();
  const frames = new Map<number, PlannedFrame | null>();
  const namedFilmAt = (time: number): NamedFilm | null => {
    const film = sceneFilmAt(compiled, media, time);
    return film && { film, folder: fingerprint(JSON.stringify([film, size, drawnWith])) };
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
  const frameAt = (index: number): PlannedFrame | null => {
    if (index >= frameCount) return null;
    const known = frames.get(index);
    if (known !== undefined) return known;
    const time = index / RAY_PREVIEW.frameRate;
    const named = filmOf(time);
    const frame = named && {
      ...size,
      film: named.film,
      clip: compiled.clipAt(time).id,
      time,
      address: `/preview/${named.folder}/${index}`,
    };
    frames.set(index, frame);
    return frame;
  };
  return { compiled, media, project: compiled.project.meta.id, frameCount, frameAt };
}

function makeFilmPlan(from: Plan): FilmPlan {
  const { compiled, frameCount, frameAt } = from;
  const frames = Array.from({ length: frameCount }, (_, index) => frameAt(index));
  const middleFrames = new Map(
    compiled.clips.flatMap(({ id, t0, t1 }) => {
      const frame = frameAt(frameIndexAt((t0 + t1) / 2));
      return frame ? [[id, frame] as const] : [];
    }),
  );
  const wanted = new Set(frames.flatMap(frame => (frame ? [frame.address] : [])));
  return { plan: from, frames, middleFrames, wanted };
}

function planFor(compiled: Compiled, media: readonly MediaItem[]): Plan {
  if (plan?.compiled !== compiled || plan.media !== media) {
    const former = plan?.project;
    plan = makePlan(compiled, media);
    if (former !== plan.project) forgetPictures();
  }
  return plan;
}

export function planFilm(compiled: Compiled, media: readonly MediaItem[]): FilmPlan {
  const current = planFor(compiled, media);
  if (filmPlan?.plan !== current) {
    filmPlan = makeFilmPlan(current);
    countReady();
  }
  return filmPlan;
}

function readyParts({ frames }: FilmPlan, stored: ReadonlySet<string>): readonly ReadyPart[] {
  const areReady = frames.map(frame => frame !== null && stored.has(frame.address));
  const starts = areReady.flatMap((isReady, index) => (isReady && !areReady[index - 1] ? [index] : []));
  return starts.map(start => {
    const end = areReady.indexOf(false, start);
    return { from: start / RAY_PREVIEW.frameRate, to: (end < 0 ? frames.length : end) / RAY_PREVIEW.frameRate };
  });
}

function countReady() {
  if (!filmPlan || shelf?.project !== filmPlan.plan.project) return;
  const { stored } = shelf;
  const { wanted, middleFrames } = filmPlan;
  let ready = 0;
  for (const address of wanted) if (stored.has(address)) ready++;
  const isFinished = ready === wanted.size;
  const parts = isFinished ? [] : readyParts(filmPlan, stored);
  usePreviewReadiness.setState({ ready, total: wanted.size, parts });
  for (const [clip, frame] of middleFrames) {
    const shown = shownPictures.get(clip);
    if (shown?.address === frame.address) continue;
    if (stored.has(frame.address)) void showPicture(clip, frame, shelf);
    else if (shown && shown.sources !== sourcesOf(frame.film)) forgetPicture(clip);
  }
}

function forgetPicture(clip: string) {
  const { [clip]: picture, ...others } = useScenePictures.getState();
  if (picture) URL.revokeObjectURL(picture);
  shownPictures.delete(clip);
  useScenePictures.setState(others, true);
}

function forgetPictures() {
  for (const picture of Object.values(useScenePictures.getState())) URL.revokeObjectURL(picture);
  shownPictures.clear();
  useScenePictures.setState({}, true);
}

async function showPicture(clip: string, { address, film, width, height }: PlannedFrame, { cache }: Shelf) {
  shownPictures.set(clip, { address, sources: sourcesOf(film) });
  const response = await cache.match(address);
  if (!response) return;
  const shortSide = RAY_PREVIEW.clipPictureShortSide;
  const size = width < height ? { resizeWidth: shortSide } : { resizeHeight: shortSide };
  const picture = await createImageBitmap(await response.blob(), size);
  const canvas = new OffscreenCanvas(picture.width, picture.height);
  canvas.getContext('2d')?.drawImage(picture, 0, 0);
  picture.close();
  const url = URL.createObjectURL(await canvas.convertToBlob({ type: 'image/jpeg' }));
  if (shownPictures.get(clip)?.address !== address) {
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
  const { frameAt, project } = planFor(compiled, media);
  const index = frameIndexAt(time);
  const from = shelfFor(project);
  if (!from) return null;
  for (let ahead = 0; ahead < RAY_PREVIEW.framesAhead; ahead++) {
    const frame = frameAt(index + ahead);
    if (frame) void load(frame.address, from);
  }
  const wanted = frameAt(index);
  return (wanted && loaded.get(wanted.address)) ?? null;
}

export function nextFrameToStore({ compiled, media, time, skipped, isReady }: Search): PlannedFrame | null {
  const current = planFilm(compiled, media);
  const stored = shelfFor(current.plan.project)?.stored;
  if (!stored || current === finishedPlan) return null;
  const { frames, middleFrames } = current;
  const from = frameIndexAt(time);
  const inOrder = [...middleFrames.values(), ...frames.slice(from), ...frames.slice(0, from)];
  const missing = inOrder.flatMap(frame =>
    frame && !stored.has(frame.address) && !skipped.has(frame.clip) ? [frame] : [],
  );
  return missing.find(frame => isReady(frame.film)) ?? missing.at(0) ?? null;
}

export async function storeFrame({ address }: PlannedFrame, picture: Promise<Blob>) {
  const target = shelf;
  if (!target) return;
  await target.cache.put(address, new Response(await picture));
  target.stored.add(address);
  countReady();
}

export async function dropOldFrames() {
  if (!filmPlan || filmPlan === finishedPlan || shelf?.project !== filmPlan.plan.project) return;
  finishedPlan = filmPlan;
  const { wanted } = filmPlan;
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
