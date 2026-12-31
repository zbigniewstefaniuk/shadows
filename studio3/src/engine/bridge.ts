import { subjectLabel } from '../model/elements.ts';
import { BAR, BEAT } from '../model/song.ts';
import type { Engine, GpuTarget } from './engine.ts';
import type { Compiled } from '../model/derive.ts';
import type { Format, MediaItem, Rgb } from '../model/types.ts';
import { playedSpan, videoDuration } from '../model/video-trim.ts';
import { NEBULA_SUBJECT } from '../constants.ts';
import { errMsg } from '../util.ts';
import {
  buildTarget,
  forgetVideo,
  isMissing,
  setTargetAccent as setAccent,
  setTargetFormat as setFormat,
  setTargetMedia,
} from '../targets/index.ts';

export const setMedia = (list: MediaItem[]): void => setTargetMedia(list);

export const setTargetAccent = (rgb: Rgb): void => setAccent(rgb);

export const setTargetFormat = (format: Format): void => setFormat(format);

export const forgetVideos = (ids: string[]): void => {
  for (const id of ids) forgetVideo(id);
};

export interface Targets {
  gpuTargets: Record<string, GpuTarget>;
  ensureAll(ids: string[]): Promise<void>;
  drop(ids: string[]): void;
  keepOnly(ids: ReadonlySet<string>): string[];
}

interface TargetReports {
  onStatus: (status: string) => void;
  onUnreadable: (subject: string, reason: string | null) => void;
  onBuilt: () => void;
}

interface Building {
  readonly cancel: AbortController;
  readonly done: Promise<void>;
}

export function createTargets(engine: Engine, { onStatus, onUnreadable, onBuilt }: TargetReports): Targets {
  const built: Record<string, GpuTarget> = {};
  const underway = new Map<string, Building>();

  function finish(id: string, target: GpuTarget) {
    built[id] = target;
    underway.delete(id);
    onStatus(underway.size ? `Building ${underway.size} more…` : '');
    onBuilt();
  }

  async function standIn(id: string, signal: AbortSignal) {
    await ensure(NEBULA_SUBJECT);
    if (!signal.aborted) finish(id, built[NEBULA_SUBJECT]);
  }

  async function build(id: string, signal: AbortSignal) {
    try {
      const data = await buildTarget(id, signal);
      if (!signal.aborted) finish(id, engine.upload(data));
    } catch (error) {
      if (signal.aborted) return;
      onUnreadable(id, errMsg(error));
      if (id !== NEBULA_SUBJECT) await standIn(id, signal);
    }
  }

  function ensure(id: string): Promise<void> {
    if (built[id]) return Promise.resolve();
    const started = underway.get(id);
    if (started) return started.done;
    onStatus(`Building ${subjectLabel(id)}…`);
    const cancel = new AbortController();
    const done = isMissing(id) ? standIn(id, cancel.signal) : build(id, cancel.signal);
    underway.set(id, { cancel, done });
    return done;
  }

  function drop(ids: string[]) {
    for (const id of ids) {
      underway.get(id)?.cancel.abort();
      underway.delete(id);
      onUnreadable(id, null);
      const target = built[id];
      if (target && target !== built[NEBULA_SUBJECT]) engine.free(target);
      delete built[id];
    }
  }

  return {
    gpuTargets: built,
    async ensureAll(ids) {
      await Promise.all(ids.map(ensure));
    },
    drop,
    keepOnly(ids) {
      const unwanted = [...Object.keys(built), ...underway.keys()].filter(id => !ids.has(id));
      drop(unwanted);
      return unwanted;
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
