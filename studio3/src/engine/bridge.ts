import { subjectLabel } from '../model/elements.ts';
import { BAR, BEAT } from '../model/song.ts';
import type { Engine, GpuTarget } from './engine.ts';
import type { Compiled } from '../model/derive.ts';
import type { MediaItem, Rgb } from '../model/types.ts';
import { playedSpan, videoDuration } from '../model/videoTrim.ts';
import { errMsg } from '../util.ts';
import { buildTarget, forgetVideo, setTargetAccent as setAccent, setTargetMedia } from '../targets/index.ts';

export const setMedia = (list: MediaItem[]): void => setTargetMedia(list);

export const setTargetAccent = (rgb: Rgb): void => setAccent(rgb);

export const forgetVideos = (ids: string[]): void => {
  for (const id of ids) forgetVideo(id);
};

export interface Targets {
  gpuTargets: Record<string, GpuTarget>;
  ensure(id: string): Promise<GpuTarget>;
  ensureAll(ids: string[]): Promise<void>;
  drop(ids: string[]): void;
  readonly building: number;
}

export function createTargets(engine: Engine, onStatus?: (status: string) => void): Targets {
  const built: Record<string, GpuTarget> = {};
  const pending: Record<string, Promise<GpuTarget>> = {};
  return {
    gpuTargets: built,
    ensure(id) {
      const ready = built[id];
      if (ready) return Promise.resolve(ready);
      if (!pending[id]) {
        onStatus?.(`Building ${subjectLabel(id)}…`);
        pending[id] = buildTarget(id)
          .then(data => {
            const uploaded = engine.upload(data);
            built[id] = uploaded;
            delete pending[id];
            const left = Object.keys(pending).length;
            onStatus?.(left ? `Building ${left} more…` : '');
            return uploaded;
          })
          .catch((error: unknown) => {
            delete pending[id];
            onStatus?.(`Could not build ${subjectLabel(id)}: ${errMsg(error)}`);
            throw error;
          });
      }
      return pending[id];
    },
    async ensureAll(ids) {
      await Promise.all(ids.map(id => this.ensure(id).catch((error: unknown) => console.warn(error))));
    },
    drop(ids) {
      for (const id of ids) {
        const target = built[id];
        if (!target) continue;
        engine.free(target);
        delete built[id];
      }
    },
    get building() {
      return Object.keys(pending).length;
    },
  };
}

export function videoTime(compiled: Compiled, media: MediaItem[], id: string, t: number): number {
  const item = media.find(entry => entry.id === id);
  const duration = videoDuration(item);
  const clips = compiled.clips;
  let index = clips.findIndex(clip => clip.subject === id && t >= clip.t0 - BAR && t < clip.t1 + 0.1);
  if (index < 0) index = clips.findLastIndex(clip => clip.subject === id && t >= clip.t0 - BAR);
  if (index < 0)
    index = Math.max(
      0,
      clips.findIndex(clip => clip.subject === id),
    );
  let first = index;
  while (first > 0 && clips[first - 1].subject === id) first--;
  const span = playedSpan(duration, clips[first].videoTrim);
  return span.skip + (Math.max(0, t - (clips[first].t0 - BAR)) % span.length);
}

export const videoRate = (compiled: Compiled, media: MediaItem[], id: string, t: number): number =>
  videoTime(compiled, media, id, t + 0.1) > videoTime(compiled, media, id, t) ? 1 : 0;

export { BEAT };
