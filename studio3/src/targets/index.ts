import {
  COMBO_FOCUS_X,
  COMBO_FOCUS_Y,
  COMBO_GRID,
  DEFAULT_ACCENT,
  LOGO_SPAN,
  NEBULA_SUBJECT,
  TITLE_SPAN,
} from '../constants.ts';
import type { TargetData } from '../engine/engine.ts';
import { elementOf, missingMedia } from '../model/elements.ts';
import { hexToRgb } from '../model/lifeCurves.ts';
import type { ClipElement, MediaItem, Rgb } from '../model/types.ts';
import { coverDepth, depthLayers, loadDepth } from './depthLayers.ts';
import { buildPhotoInWorker } from './photoPool.ts';
import { coverPixels, loadImageElement } from './sampling.ts';
import { drawContained, drawTitle, fitLogo, maskTarget, nebula, type WindowPhoto } from './shapes.ts';
import { getVideo, videoPlane } from './video.ts';

export { forgetVideo } from './video.ts';

let mediaList: MediaItem[] = [];
let accent: Rgb = hexToRgb(DEFAULT_ACCENT);

export const setTargetMedia = (list: MediaItem[]): void => {
  mediaList = list;
};

export const setTargetAccent = (rgb: Rgb): void => {
  accent = rgb;
};

function libraryMedia(id: string): MediaItem {
  const media = mediaList.find(item => item.id === id);
  if (!media) throw new Error('pick an image in the Inspector');
  return media;
}

async function windowPhoto(id: string): Promise<WindowPhoto> {
  const media = libraryMedia(id);
  const grid = COMBO_GRID;
  const image = await loadImageElement(media.src);
  const depth = await loadDepth(media, true);
  const layers = depthLayers(
    coverPixels(image, grid, grid, COMBO_FOCUS_X, COMBO_FOCUS_Y),
    coverDepth(depth, grid, grid, COMBO_FOCUS_X, COMBO_FOCUS_Y),
    grid,
    grid,
  );
  return { layers, grid };
}

async function logoTarget(logoId: string, photo?: WindowPhoto): Promise<TargetData> {
  const logo = await loadImageElement(libraryMedia(logoId).src);
  return fitLogo(maskTarget(drawContained(logo), { span: LOGO_SPAN, depthJitter: 0.1, accent, photo }));
}

async function elementTarget(element: ClipElement): Promise<TargetData> {
  switch (element.kind) {
    case 'text':
      return maskTarget(drawTitle(element.text.split('\n'), element.hot || null), {
        span: TITLE_SPAN,
        depthJitter: 0.03,
        accent,
      });
    case 'logo':
      return logoTarget(element.logo);
    case 'logoPhoto':
      return logoTarget(element.logo, await windowPhoto(element.photo));
  }
}

export async function buildTarget(id: string): Promise<TargetData> {
  if (id === NEBULA_SUBJECT || missingMedia(id, mediaList)) return nebula();
  const element = elementOf(id);
  if (element) return elementTarget(element);
  const media = libraryMedia(id);
  if (media.type === 'photo') return buildPhotoInWorker(media);
  const video = await getVideo(media);
  const stack = video.rgbd ? video.rgbd.stack || 2 : 1;
  const target = videoPlane(video.el.videoWidth / (video.el.videoHeight / stack), video.rgbd);
  target.video = video;
  return target;
}
