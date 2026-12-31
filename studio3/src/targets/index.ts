import { DEFAULT_ACCENT, NEBULA_SUBJECT, PHONE_FORMAT } from '../constants.ts';
import type { TargetData } from '../engine/engine.ts';
import { elementOf, missingMedia } from '../model/elements.ts';
import { hexToRgb } from '../model/life-curves.ts';
import type { ClipElement, Format, MediaItem, Rgb } from '../model/types.ts';
import { buildInWorker } from './target-pool.ts';
import type { TargetRecipe } from './target-worker.ts';
import { getVideo } from './video.ts';

export { forgetVideo } from './video.ts';

let mediaList: MediaItem[] = [];
let accent: Rgb = hexToRgb(DEFAULT_ACCENT);
let titleScale = 1;

export const setTargetMedia = (list: MediaItem[]): void => {
  mediaList = list;
};

export const setTargetAccent = (rgb: Rgb): void => {
  accent = rgb;
};

export const setTargetFormat = ({ w, h }: Format): void => {
  titleScale = Math.sqrt((w / h) * (PHONE_FORMAT.h / PHONE_FORMAT.w));
};

const fromPage = (path: string): string => new URL(path, document.baseURI).href;

function libraryMedia(id: string): MediaItem {
  const media = mediaList.find(item => item.id === id);
  if (!media) throw new Error('pick an image in the Inspector');
  return media;
}

function forWorker(id: string): MediaItem {
  const media = libraryMedia(id);
  return { ...media, src: fromPage(media.src), depth: media.depth ? fromPage(media.depth) : undefined };
}

function elementRecipe(element: ClipElement): TargetRecipe {
  switch (element.kind) {
    case 'text':
      return {
        kind: 'text',
        lines: element.text.split('\n'),
        hotWord: element.hot || null,
        accent,
        scale: titleScale,
      };
    case 'logo':
      return { kind: 'logo', logo: forWorker(element.logo), window: null, accent };
    case 'logoPhoto':
      return { kind: 'logo', logo: forWorker(element.logo), window: forWorker(element.photo), accent };
    case 'empty':
      return { kind: 'empty' };
  }
}

async function buildVideo(media: MediaItem, signal: AbortSignal): Promise<TargetData> {
  const video = await getVideo(media);
  const stack = video.rgbd ? video.rgbd.stack || 2 : 1;
  const aspect = video.el.videoWidth / (video.el.videoHeight / stack);
  return { ...(await buildInWorker({ kind: 'video', aspect, rgbd: video.rgbd }, signal)), video };
}

export const isMissing = (id: string): boolean => missingMedia(id, mediaList) !== undefined;

export async function buildTarget(id: string, signal: AbortSignal): Promise<TargetData> {
  if (id === NEBULA_SUBJECT) return buildInWorker({ kind: 'nebula' }, signal);
  const element = elementOf(id);
  if (element) return buildInWorker(elementRecipe(element), signal);
  if (libraryMedia(id).type === 'video') return buildVideo(libraryMedia(id), signal);
  return buildInWorker({ kind: 'photo', photo: forWorker(id) }, signal);
}
