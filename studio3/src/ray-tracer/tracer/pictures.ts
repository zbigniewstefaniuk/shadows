import { FRAME_RATE, MEDIA_WAIT_MS, VIDEO_ENDINGS, VIDEO_SEEK_MARGIN } from '../constants.ts';
import type { ClipCut } from '../film/types.ts';
import { setSampling } from './gl.ts';

export interface Picture {
  readonly texture: WebGLTexture;
  readonly aspect: number;
  readonly layers: number;
  show(second: number): Promise<void>;
}

const COLOR_ONLY = 1;
const COLOR_AND_DEPTH = 2;

const isVideo = (address: string): boolean => VIDEO_ENDINGS.some(ending => address.endsWith(`.${ending}`));

function uploadPicture(gl: WebGL2RenderingContext, texture: WebGLTexture, source: TexImageSource): void {
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
  gl.generateMipmap(gl.TEXTURE_2D);
  setSampling(gl, gl.TEXTURE_2D, gl.LINEAR_MIPMAP_LINEAR, gl.CLAMP_TO_EDGE);
}

function once(video: HTMLVideoElement, event: 'loadeddata' | 'seeked', address: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const waiting = new AbortController();
    const { signal } = waiting;
    const finish = (end: () => void) => () => {
      clearTimeout(timer);
      waiting.abort();
      end();
    };
    const fail = (reason: string) => finish(() => reject(new Error(`The video ${address} ${reason}`)));
    const timer = setTimeout(fail('took too long to load'), MEDIA_WAIT_MS);
    video.addEventListener(event, finish(resolve), { signal });
    video.addEventListener('error', fail('cannot be read'), { signal });
  });
}

async function openVideo(gl: WebGL2RenderingContext, address: string, layers: number): Promise<Picture> {
  const video = document.createElement('video');
  video.muted = true;
  video.preload = 'auto';
  const loaded = once(video, 'loadeddata', address);
  video.src = address;
  try {
    await loaded;
  } catch (error) {
    video.removeAttribute('src');
    video.load();
    throw error;
  }
  const texture = gl.createTexture();
  const lastSecond = video.duration - 1 / FRAME_RATE;
  let shown = -1;
  return {
    texture,
    aspect: (video.videoWidth * layers) / video.videoHeight,
    layers,
    async show(second) {
      const wanted = Math.min(lastSecond, Math.max(0, second)) + VIDEO_SEEK_MARGIN;
      if (wanted === shown) return;
      const seeked = once(video, 'seeked', address);
      video.currentTime = wanted;
      await seeked;
      uploadPicture(gl, texture, video);
      shown = wanted;
    },
  };
}

function stackOf(info: unknown): number {
  if (typeof info !== 'object' || info === null || !('stack' in info)) return COLOR_AND_DEPTH;
  return typeof info.stack === 'number' ? info.stack : COLOR_AND_DEPTH;
}

async function openDeepVideo(gl: WebGL2RenderingContext, { name, depth }: DeepCut): Promise<Picture> {
  const response = await fetch(`${depth}.json`, { signal: AbortSignal.timeout(MEDIA_WAIT_MS) });
  if (!response.ok) return openVideo(gl, name, COLOR_ONLY);
  return openVideo(gl, `${depth}.mp4`, stackOf(await response.json()));
}

export async function loadPhoto(address: string): Promise<ImageBitmap> {
  const response = await fetch(address, { signal: AbortSignal.timeout(MEDIA_WAIT_MS) });
  if (!response.ok) throw new Error(`The photo ${address} cannot be read`);
  return createImageBitmap(await response.blob());
}

async function openPhoto(gl: WebGL2RenderingContext, address: string): Promise<Picture> {
  const photo = await loadPhoto(address);
  const texture = gl.createTexture();
  uploadPicture(gl, texture, photo);
  return { texture, aspect: photo.width / photo.height, layers: COLOR_ONLY, show: () => Promise.resolve() };
}

async function openDeepPhoto(gl: WebGL2RenderingContext, { name, depth }: DeepCut): Promise<Picture> {
  const [photo, relief] = await Promise.all([loadPhoto(name), loadPhoto(depth)]);
  const { width, height } = photo;
  const stacked = new OffscreenCanvas(width, height * COLOR_AND_DEPTH);
  const context = stacked.getContext('2d');
  if (!context) throw new Error(`The photo ${name} cannot be drawn`);
  context.drawImage(photo, 0, 0);
  context.drawImage(relief, 0, height, width, height);
  const texture = gl.createTexture();
  uploadPicture(gl, texture, stacked);
  return { texture, aspect: width / height, layers: COLOR_AND_DEPTH, show: () => Promise.resolve() };
}

type DeepCut = ClipCut & Required<Pick<ClipCut, 'depth'>>;
const isDeep = (cut: ClipCut): cut is DeepCut => cut.depth !== undefined;

export function openPicture(gl: WebGL2RenderingContext, cut: ClipCut): Promise<Picture> {
  if (isVideo(cut.name)) return isDeep(cut) ? openDeepVideo(gl, cut) : openVideo(gl, cut.name, COLOR_ONLY);
  return isDeep(cut) ? openDeepPhoto(gl, cut) : openPhoto(gl, cut.name);
}
