import {
  COMBO_FOCUS_X,
  COMBO_FOCUS_Y,
  COMBO_GRID,
  LOGO_DEPTH_JITTER,
  LOGO_FIT,
  LOGO_SPAN,
  TITLE_DEPTH_JITTER,
  TITLE_SPAN,
} from '../constants.ts';
import type { TargetData } from '../engine/engine.ts';
import type { MediaItem, Rgb } from '../model/types.ts';
import { errMsg } from '../util.ts';
import { photoKey, storedPhoto, storePhoto } from './built-photos.ts';
import { depthLayers } from './depth-layers.ts';
import { coverDepth, loadDepth } from './photo-files.ts';
import { portrait } from './portrait.ts';
import { coverPixels, loadBitmap } from './sampling.ts';
import { drawContained, drawTitle, emptyCloud, fitTarget, maskTarget, nebula, type WindowPhoto } from './shapes.ts';
import { videoPlane, type RgbdInfo } from './video-plane.ts';

export type TargetRecipe =
  | { readonly kind: 'nebula' }
  | { readonly kind: 'empty' }
  | { readonly kind: 'photo'; readonly photo: MediaItem }
  | { readonly kind: 'video'; readonly aspect: number; readonly rgbd: RgbdInfo | null }
  | {
      readonly kind: 'text';
      readonly lines: string[];
      readonly hotWord: string | null;
      readonly accent: Rgb;
      readonly scale: number;
    }
  | { readonly kind: 'logo'; readonly logo: MediaItem; readonly window: MediaItem | null; readonly accent: Rgb };

export type TargetReply = { readonly target: TargetData } | { readonly error: string };

interface TargetWorkerScope {
  addEventListener(type: 'message', listener: (event: MessageEvent<TargetRecipe>) => void): void;
  postMessage(reply: TargetReply, transfer: Transferable[]): void;
}

const scope = globalThis as unknown as TargetWorkerScope;

async function windowPhoto(photo: MediaItem): Promise<WindowPhoto> {
  const grid = COMBO_GRID;
  const layers = depthLayers(
    coverPixels(await loadBitmap(photo.src), grid, grid, COMBO_FOCUS_X, COMBO_FOCUS_Y),
    coverDepth(await loadDepth(photo, true), grid, grid, COMBO_FOCUS_X, COMBO_FOCUS_Y),
    grid,
    grid,
  );
  return { layers, grid };
}

const buildPhoto = async (photo: MediaItem): Promise<TargetData> =>
  portrait(await loadBitmap(photo.src), await loadDepth(photo), photo.fx, photo.fy);

async function photoTarget(photo: MediaItem): Promise<TargetData> {
  if (import.meta.env.DEV) return buildPhoto(photo);
  const key = await photoKey(photo);
  const stored = await storedPhoto(key).catch(() => null);
  if (stored) return stored;
  const target = await buildPhoto(photo);
  storePhoto(key, target).catch(() => {});
  return target;
}

async function build(recipe: TargetRecipe): Promise<TargetData> {
  switch (recipe.kind) {
    case 'nebula':
      return nebula();
    case 'empty':
      return emptyCloud();
    case 'photo':
      return photoTarget(recipe.photo);
    case 'video':
      return videoPlane(recipe.aspect, recipe.rgbd);
    case 'text':
      return fitTarget(
        maskTarget(drawTitle(recipe.lines, recipe.hotWord), {
          span: TITLE_SPAN,
          depthJitter: TITLE_DEPTH_JITTER,
          accent: recipe.accent,
        }),
        recipe.scale,
      );
    case 'logo':
      return fitTarget(
        maskTarget(drawContained(await loadBitmap(recipe.logo.src)), {
          span: LOGO_SPAN,
          depthJitter: LOGO_DEPTH_JITTER,
          accent: recipe.accent,
          photo: recipe.window ? await windowPhoto(recipe.window) : undefined,
        }),
        LOGO_FIT,
      );
  }
}

function transferablesOf(target: TargetData): Transferable[] {
  const buffers = new Set<ArrayBufferLike>([target.pos.buffer, target.col.buffer]);
  if (target.mask) buffers.add(target.mask.buffer);
  return [...buffers].filter((buffer): buffer is ArrayBuffer => buffer instanceof ArrayBuffer);
}

scope.addEventListener('message', event => {
  build(event.data).then(
    target => scope.postMessage({ target }, transferablesOf(target)),
    (error: unknown) => scope.postMessage({ error: errMsg(error) }, []),
  );
});
