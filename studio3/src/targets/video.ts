import { BASE_SIZE, MAX_PARTICLES, VIDEO_OVERSCAN, VIDEO_PLAIN_GAIN, VIDEO_PUSH_STACK } from '../constants.ts';
import { type TargetData, type TargetVideo } from '../engine/engine.ts';
import type { MediaItem } from '../model/types.ts';
import { newTarget, r2u, r2v, setParticle } from './sampling.ts';

interface RgbdInfo {
  stack?: number;
  gain?: number;
}

interface LoadedVideo extends TargetVideo {
  rgbd: RgbdInfo | null;
}

const videos = new Map<string, Promise<LoadedVideo>>();

const isRgbdInfo = (value: unknown): value is RgbdInfo => typeof value === 'object' && value !== null;

async function fetchRgbd(url: string): Promise<RgbdInfo | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const json: unknown = await response.json();
    return isRgbdInfo(json) ? json : null;
  } catch {
    return null;
  }
}

async function openVideo(media: MediaItem): Promise<LoadedVideo> {
  const base = media.src.replace(/\.[^./]+$/, '');
  let rgbd: RgbdInfo | null = null;
  let suffix = '';
  for (const candidate of ['_rgbdp', '_rgbd']) {
    rgbd = await fetchRgbd(base + candidate + '.json');
    if (rgbd) {
      suffix = candidate;
      break;
    }
  }
  const src = rgbd ? base + suffix + '.mp4' : media.src;
  const element = document.createElement('video');
  element.src = src;
  element.muted = true;
  element.loop = false;
  element.playsInline = true;
  element.preload = 'auto';
  element.crossOrigin = 'anonymous';
  await new Promise<void>((resolve, reject) => {
    element.addEventListener('loadeddata', () => resolve(), { once: true });
    element.addEventListener('error', () => reject(new Error('could not load ' + src)), { once: true });
  });
  return { el: element, tex: null, rgbd };
}

export function getVideo(media: MediaItem): Promise<LoadedVideo> {
  const cached = videos.get(media.id);
  if (cached) return cached;
  const loading = openVideo(media);
  videos.set(media.id, loading);
  loading.catch(() => {
    if (videos.get(media.id) === loading) videos.delete(media.id);
  });
  return loading;
}

export function forgetVideo(id: string): void {
  const loading = videos.get(id);
  if (!loading) return;
  videos.delete(id);
  loading
    .then(video => {
      video.el.pause();
      video.el.removeAttribute('src');
      video.el.load();
    })
    .catch(() => {});
}

export function videoPlane(aspect: number, rgbd: RgbdInfo | null): TargetData {
  const target = newTarget();
  const kind = (rgbd ? (rgbd.stack === VIDEO_PUSH_STACK ? 20 : 10) : 2) + aspect;
  const span = 1 + 2 * VIDEO_OVERSCAN;
  const size = Math.round(BASE_SIZE * span);
  for (let i = 0; i < MAX_PARTICLES; i++)
    setParticle(target, i, {
      x: r2u(i) * span - VIDEO_OVERSCAN,
      y: r2v(i) * span - VIDEO_OVERSCAN,
      z: 0,
      w: kind,
      r: 128,
      g: 128,
      b: 128,
      size,
    });
  target.gain = rgbd && rgbd.gain ? rgbd.gain : VIDEO_PLAIN_GAIN;
  return target;
}
