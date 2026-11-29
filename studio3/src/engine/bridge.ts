/* Loads the shared particle-target builder (/js/targets.js, owned by the AI-depth work) as a classic script
   and gives it the few globals it reads. Keeps one uploaded GPU target per subject. */
import { VARIANTS, ELEMENTS } from '../model/project.ts';
import { clamp, smooth, BAR, BEAT } from '../model/song.ts';
import type { Engine, GpuTarget, TargetData } from './engine.ts';
import type { Compiled } from '../model/derive.ts';
import type { MediaItem, Variant } from '../model/types.ts';
import { errMsg } from '../util.ts';

/* globals shared with the classic scripts /assets/brand.js and /js/targets.js */
declare global {
  interface Window {
    BRAND?: unknown;
    buildTarget?: (id: string) => Promise<TargetData>;
    /** drop targets.js's cached video element for a subject */
    forgetVideo?: (id: string) => void;
    EDIT?: { variant: Variant };
  }
}

const loadScript = (src: string) =>
  new Promise<void>((res, rej) => {
    const s = document.createElement('script');
    s.src = src;
    s.addEventListener('load', () => res());
    s.addEventListener('error', () => rej(new Error('could not load ' + src)));
    document.head.appendChild(s);
  });
let booted: Promise<void> | null = null;
export function bootTargets(): Promise<void> {
  if (booted) return booted;
  Object.assign(window, {
    clamp,
    smooth,
    VARIANT: Object.fromEntries(Object.entries(VARIANTS).map(([k, v]) => [k, { title: v.title, accent: v.accent }])),
    EDIT: { variant: 'wyhi' },
  });
  booted = (async () => {
    if (!window.BRAND) await loadScript('/assets/brand.js');
    if (!window.buildTarget) await loadScript('/js/targets.js');
  })();
  return booted;
}
// MEDIA is a top-level `let` in targets.js: only code evaluated in the global scope can assign it
// oxlint-disable-next-line no-new-func -- deliberate: reaches a classic script's top-level binding
const assignMedia = new Function('m', 'MEDIA = m;') as (m: MediaItem[]) => void;
export const setMedia = (list: MediaItem[]) => assignMedia(list);
export const setTargetVariant = (v: Variant) => {
  (window.EDIT ??= { variant: v }).variant = v;
};
/** reload these subjects' video files on their next build (a new RGB-D version, a removed clip) */
export const forgetVideos = (ids: string[]) => {
  for (const id of ids) window.forgetVideo?.(id);
};

/** GPU targets by subject id, built on demand */
export interface Targets {
  TG: Record<string, GpuTarget>;
  ensure(id: string): Promise<GpuTarget>;
  /** builds each (failures are logged, not thrown) */
  ensureAll(ids: string[]): Promise<void>;
  drop(ids: string[]): void;
  /** targets still building */
  readonly building: number;
}
export function createTargets(E: Engine, onStatus?: (s: string) => void): Targets {
  const TG: Record<string, GpuTarget> = {},
    pending: Record<string, Promise<GpuTarget>> = {};
  const label = (id: string) => ELEMENTS[id] || id;
  return {
    TG,
    ensure(id) {
      if (TG[id]) return Promise.resolve(TG[id]);
      if (!pending[id]) {
        const build = window.buildTarget;
        if (!build) return Promise.reject(new Error('/js/targets.js is not loaded'));
        onStatus?.(`Building ${label(id)}…`);
        pending[id] = build(id)
          .then(T => {
            TG[id] = E.upload(T);
            delete pending[id];
            onStatus?.('');
            return TG[id];
          })
          .catch((e: unknown) => {
            delete pending[id];
            onStatus?.(`Could not build ${label(id)}: ${errMsg(e)}`);
            throw e;
          });
      }
      return pending[id];
    },
    async ensureAll(ids) {
      for (const id of ids) {
        try {
          await this.ensure(id);
        } catch (e) {
          console.warn(e);
        }
      }
    },
    drop(ids) {
      for (const id of ids)
        if (TG[id]) {
          E.free(TG[id]);
          delete TG[id];
        }
    },
    get building() {
      return Object.keys(pending).length;
    },
  };
}
/* video timing: real speed (1×) from one bar before the clip (or run of clips) that shows it, looping from the start */
export function videoTime(C: Compiled, media: MediaItem[], id: string, t: number): number {
  const m = media.find(x => x.id === id),
    dur = Math.max(0.5, m?.duration || 8) - 0.05,
    cl = C.clips;
  let k = cl.findIndex(c => c.subject === id && t >= c.t0 - BAR && t < c.t1 + 0.1);
  if (k < 0)
    k = Math.max(
      0,
      cl.findIndex(c => c.subject === id),
    );
  let s = k;
  while (s > 0 && cl[s - 1].subject === id) s--;
  return Math.max(0, t - (cl[s].t0 - BAR)) % dur;
}
/* preview playback rate: 1×, or 0 across a loop point so the preview re-seeks to the start instead of drifting */
export const videoRate = (C: Compiled, media: MediaItem[], id: string, t: number): number =>
  videoTime(C, media, id, t + 0.1) > videoTime(C, media, id, t) ? 1 : 0;
export { BEAT };
