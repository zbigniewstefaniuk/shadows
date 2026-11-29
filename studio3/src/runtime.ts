/* Runtime: one engine, the compiled project, particle targets, audio + video sync, and the MP4 renderer. */
import { compile, type Compiled } from './model/derive.ts';
import { createEngine, NMAX, type Engine } from './engine/engine.ts';
import { drawFrame, type FrameOptions } from './engine/frame.ts';
import {
  bootTargets,
  createTargets,
  setMedia,
  setTargetVariant,
  forgetVideos,
  videoTime,
  videoRate,
  type Targets,
} from './engine/bridge.ts';
import { useStudio, usePlay, type Quality } from './store.ts';
import { DUR, clamp } from './model/song.ts';
import type { Project, Variant } from './model/types.ts';
import { errMsg } from './util.ts';

export interface RenderState {
  done: number;
  total: number;
  status: string;
  stop: boolean;
  file?: string;
  /** the H.264 file made from a master */
  delivery?: string;
}
export interface RenderProgress {
  done: number;
  total: number;
  /** seconds */
  elapsed?: number;
  left?: number;
  encoding?: boolean;
}
export interface RenderOptions {
  fps: number;
  /** motion-blur samples per frame */
  sub: number;
  w: number;
  h: number;
  count: number;
  /** full shutter sweeps averaged per frame (smoother skin and edges; cost scales with it) */
  passes?: number;
  /** h264: 8-bit JPEG frames → MP4. prores: 16-bit frames streamed into a ProRes 422 HQ master + an H.264 copy */
  output?: 'h264' | 'prores';
  name?: string;
}
export interface RenderPreset extends RenderOptions {
  label: string;
}
interface Runtime {
  E: Engine | null;
  T: Targets | null;
  C: Compiled | null;
  canvas: HTMLCanvasElement | null;
  audio: HTMLAudioElement | null;
  rendering: boolean;
  needDraw: boolean;
  lastProject: Project | null;
  variant: Variant | null;
  /** preview frames per second */
  fps: number;
  render: RenderState | null;
  /** preview draws drafts until this time (performance.now ms) */
  interactUntil: number;
  draftShown: boolean;
  /* debug hooks for automated checks (window.__studio3) */
  drawAt(t: number, opts?: FrameOptions): void;
  still(t: number, n: number, opts?: FrameOptions & { w?: number; h?: number }): Promise<number>;
  store: typeof useStudio;
  play: typeof usePlay;
  /** render entry points for automated checks (set at the end of this module) */
  renderApi?: { renderRange: typeof renderRange; measureRender: typeof measureRender; presets: typeof RENDER_PRESETS };
}

export const RT: Runtime = {
  E: null,
  T: null,
  C: null,
  canvas: null,
  audio: null,
  rendering: false,
  needDraw: true,
  lastProject: null,
  variant: null,
  fps: 0,
  render: null,
  interactUntil: 0,
  draftShown: false,
  /* draw any time, or save a still through the studio server */
  drawAt(t, opts = {}) {
    if (RT.E && RT.C && RT.T) drawFrame(RT.E, RT.C, RT.T.TG, t, { sub: 1, count: NMAX / 2, fps: 30, ...opts });
  },
  async still(t, n, { w = 540, h = 960, ...opts } = {}) {
    const E = RT.E,
      canvas = RT.canvas;
    if (!E || !canvas) return 0;
    const was = E.size;
    RT.rendering = true;
    E.setSize(w, h);
    await seekVideos(t);
    RT.drawAt(t, opts);
    E.sync();
    const blob = await (await fetch(canvas.toDataURL('image/jpeg', 0.92))).blob();
    const r = await fetch(`/frames/${String(n).padStart(5, '0')}.jpg`, { method: 'PUT', body: blob });
    E.setSize(was[0], was[1]);
    RT.rendering = false;
    RT.needDraw = true;
    return r.status;
  },
  store: useStudio,
  play: usePlay,
};
export const QUALITY: Record<Quality, number> = { 1: NMAX / 4, 2: NMAX / 2, 4: NMAX };

export async function startRuntime(canvas: HTMLCanvasElement, audio: HTMLAudioElement) {
  RT.canvas = canvas;
  RT.audio = audio;
  const E = createEngine(canvas);
  E.setSize(540, 960);
  RT.E = E;
  await bootTargets();
  RT.T = createTargets(E, s => useStudio.getState().setStatus(s));
  syncProject(true);
  /* edits arrive many times per frame while dragging: compile at most once per frame */
  /* During a burst of edits (a drag), recompile at most every 90 ms so rebuilding motion tables never
     steals frames from the timeline; the first and the last edit of a drag always compile. */
  let queued = false,
    lastCompile = 0;
  const COMPILE_EVERY = 90;
  useStudio.subscribe(s => {
    if (s.project === RT.lastProject) return;
    const inBurst = performance.now() < RT.interactUntil;
    markInteraction();
    if (queued) return;
    queued = true;
    const run = () => {
      queued = false;
      lastCompile = performance.now();
      syncProject();
    };
    const wait = inBurst ? COMPILE_EVERY - (performance.now() - lastCompile) : 0;
    if (wait > 0) setTimeout(() => requestAnimationFrame(run), wait);
    else requestAnimationFrame(run);
  });
  useStudio.subscribe((s, prev) => {
    if (s.media !== prev.media) {
      setMedia(s.media);
    }
  });
  requestAnimationFrame(loop);
}
export function syncProject(force = false) {
  const s = useStudio.getState(),
    p = s.project,
    T = RT.T;
  if (!p || !T || (!force && p === RT.lastProject)) return;
  setMedia(s.media);
  if (RT.variant !== p.variant) {
    setTargetVariant(p.variant);
    if (RT.variant) T.drop(['logo', 'title', 'js', 'eo', 'combo']);
    RT.variant = p.variant;
  }
  RT.lastProject = p;
  RT.C = compile(p, force ? null : RT.C); // reuses unchanged motion/emitter tables
  RT.needDraw = true;
  const ids = new Set(['nebula', ...p.clips.map(c => c.subject)]);
  if (p.emitters.some(e => e.type === 'logo' && e.enabled !== false)) ids.add('logo');
  if ([...ids].some(id => !T.TG[id]))
    void T.ensureAll([...ids]).then(() => {
      RT.needDraw = true;
    });
}
/** rebuild these subjects from their files (new depth map or RGB-D clip, removed media) */
export const invalidateMedia = (ids: string[]) => {
  forgetVideos(ids);
  RT.T?.drop(ids);
  syncProject(true);
};

/* ---------- preview loop ---------- */
let fpsN = 0,
  fpsT = performance.now();
/* While you drag, scrub or edit, the preview draws a fast draft (65k particles, no motion blur: one evaluation
   instead of two) and refines to full quality once you have been still for 150 ms. */
const DRAFT_COUNT = NMAX / 8,
  REFINE_MS = 150;
export const markInteraction = () => {
  RT.interactUntil = performance.now() + REFINE_MS;
  RT.needDraw = true;
};
function loop() {
  const play = usePlay.getState();
  if (play.playing && RT.audio) {
    const t = RT.audio.currentTime;
    play.setT(t);
    if (RT.audio.ended || t >= DUR - 0.02) setPlaying(false);
  }
  const now0 = performance.now(),
    interacting = !play.playing && now0 < RT.interactUntil;
  if (!interacting && RT.draftShown) RT.needDraw = true; // refine the last draft
  const { E, T, C } = RT;
  if (E && T && C && !RT.rendering && (play.playing || RT.needDraw)) {
    RT.needDraw = false;
    const t = usePlay.getState().t,
      full = QUALITY[useStudio.getState().view.quality] || NMAX / 4;
    previewVideos(t, E, T, C);
    try {
      drawFrame(
        E,
        C,
        T.TG,
        t,
        interacting
          ? { count: Math.min(full, DRAFT_COUNT), sub: 1, fps: 60, still: true }
          : { count: full, sub: 1, fps: 60 },
      );
      RT.draftShown = interacting;
    } catch (e) {
      useStudio.getState().setError(errMsg(e));
    }
    fpsN++;
    const now = performance.now();
    if (now - fpsT > 1000) {
      RT.fps = Math.round((fpsN * 1000) / (now - fpsT));
      fpsN = 0;
      fpsT = now;
    }
  }
  requestAnimationFrame(loop);
}
usePlay.subscribe((s, prev) => {
  if (s.t === prev.t) return;
  if (s.playing) RT.needDraw = true;
  else markInteraction(); // scrubbing
});
export function setPlaying(on: boolean) {
  const play = usePlay.getState(),
    audio = RT.audio;
  if (on === play.playing || !audio) return;
  if (on) {
    audio.currentTime = play.t;
    audio
      .play()
      .then(() => play.setPlaying(true))
      .catch(() => play.setPlaying(false));
    play.setPlaying(true);
  } else {
    audio.pause();
    play.setPlaying(false);
    if (RT.T)
      for (const g of Object.values(RT.T.TG)) {
        if (g.video) g.video.el.pause();
      }
    RT.needDraw = true;
  }
}
export function seek(t: number) {
  const play = usePlay.getState();
  play.setT(t);
  if (play.playing && RT.audio) RT.audio.currentTime = clamp(t, 0, DUR - 0.01);
  RT.needDraw = true;
}

function previewVideos(t: number, E: Engine, T: Targets, C: Compiled) {
  const S = C.stateAt(t),
    on = new Set([S.a, S.b]),
    media = useStudio.getState().media,
    playing = usePlay.getState().playing;
  for (const id in T.TG) {
    const g = T.TG[id];
    if (!g.video) continue;
    const el = g.video.el;
    if (!on.has(id)) {
      if (!el.paused) el.pause();
      continue;
    }
    const vt = videoTime(C, media, id, t);
    if (playing) {
      const r = videoRate(C, media, id, t);
      if (r > 0.05) {
        el.playbackRate = clamp(r, 0.25, 4);
        if (el.paused) el.play().catch(() => {});
        if (Math.abs(el.currentTime - vt) > 0.3 && !el.seeking) el.currentTime = vt;
      } else {
        if (!el.paused) el.pause();
        if (!el.seeking) el.currentTime = vt;
      }
    } else {
      if (!el.paused) el.pause();
      if (Math.abs(el.currentTime - vt) > 0.02 && !el.seeking) el.currentTime = vt;
    }
    E.updateVideo(g);
  }
}
async function seekVideos(t: number) {
  const { E, T, C } = RT;
  if (!E || !T || !C) return;
  const S = C.stateAt(t),
    media = useStudio.getState().media;
  for (const id of new Set([S.a, S.b])) {
    const g = T.TG[id];
    if (!g || !g.video) continue;
    const el = g.video.el,
      vt = videoTime(C, media, id, t);
    if (Math.abs(el.currentTime - vt) > 1 / 240 || el.readyState < 2)
      await new Promise<void>(res => {
        const done = () => res();
        el.addEventListener('seeked', done, { once: true });
        el.currentTime = vt;
        setTimeout(done, 4000);
      });
    E.updateVideo(g);
  }
}

/* ---------- render (frames → studio server → ffmpeg) ---------- */
export const RENDER_PRESETS = {
  draft: { label: 'Draft · 540×960 · 30 fps · MP4', fps: 30, sub: 1, w: 540, h: 960, count: NMAX / 2, passes: 1 },
  final: {
    label: 'Final · 1080×1920 · 60 fps · MP4 · 4 passes',
    fps: 60,
    sub: 3,
    w: 1080,
    h: 1920,
    count: NMAX,
    passes: 4,
  },
  master: {
    label: 'Master · 1080×1920 · 60 fps · ProRes 10-bit + MP4 · 8 passes',
    fps: 60,
    sub: 3,
    w: 1080,
    h: 1920,
    count: NMAX,
    passes: 8,
    output: 'prores',
  },
} satisfies Record<string, RenderPreset>;
export type RenderPresetName = keyof typeof RENDER_PRESETS;
/** what a master costs on disk: ProRes 422 HQ ≈ 0.95 MB per 1080×1920 frame */
export const masterBytes = (frames: number, w: number, h: number) => frames * 0.95e6 * ((w * h) / (1080 * 1920));
/** JSON from the studio server, or an error carrying its message */
const serverJson = async <T>(res: Response): Promise<T> => {
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok || j.error) throw new Error(j.error || `the studio server answered ${res.status}`);
  return j;
};
/** seconds one frame of these settings takes on this machine (renders two frames at t; the first warms up) */
export async function measureRender(opts: RenderOptions, t: number): Promise<number | null> {
  const { E, T, C, canvas } = RT;
  if (RT.rendering || !E || !T || !C || !canvas) return null;
  setPlaying(false);
  RT.rendering = true;
  const was = E.size;
  E.setSize(opts.w, opts.h);
  try {
    await seekVideos(t);
    const frame = () => {
      drawFrame(E, C, T.TG, t, { sub: opts.sub, count: opts.count, fps: opts.fps, passes: opts.passes });
      E.sync();
    };
    frame();
    const a = performance.now();
    frame();
    return (performance.now() - a) / 1000;
  } finally {
    E.setSize(was[0], was[1]);
    RT.rendering = false;
    RT.needDraw = true;
  }
}

export async function renderRange(
  t0: number,
  t1: number,
  opts: RenderOptions,
  onProgress?: (p: RenderProgress) => void,
): Promise<RenderState | null> {
  const { E, T, canvas, C: C0 } = RT;
  if (RT.rendering || !E || !T || !canvas || !C0) return null;
  setPlaying(false);
  RT.rendering = true;
  const { fps, sub, w, h, count, name, passes = 1, output = 'h264' } = opts,
    master = output === 'prores',
    total = Math.round((t1 - t0) * fps),
    was = E.size,
    started = performance.now(),
    render: RenderState = { done: 0, total, status: 'running', stop: false };
  RT.render = render;
  E.setSize(w, h);
  if (master) E.setOutput16(true);
  let streaming = false;
  try {
    await T.ensureAll([...new Set(['nebula', ...C0.P.clips.map(c => c.subject)])]);
    if (master) {
      await serverJson(
        await fetch('/master/start', { method: 'POST', body: JSON.stringify({ w, h, fps, t0, t1, name }) }),
      );
      streaming = true;
    } else await serverJson(await fetch('/clear', { method: 'POST' }));
    for (let f = 0; f < total; f++) {
      if (render.stop) throw new Error('stopped');
      const t = t0 + f / fps,
        C = RT.C ?? C0; // edits made while rendering apply from the next frame
      await seekVideos(t);
      drawFrame(E, C, T.TG, t, { sub, count, fps, passes });
      if (master) {
        // 16-bit frame straight into the master's ffmpeg. As a Blob: Chromium uploads a 12 MB typed-array body
        // 10-30x slower (0.4-1.2 s vs ~40 ms), and the Blob's copy frees the engine's reused array at once.
        await serverJson(await fetch('/master/frame', { method: 'PUT', body: new Blob([E.readFrame16()]) }));
      } else {
        const blob = await (await fetch(canvas.toDataURL('image/jpeg', 0.94))).blob();
        let res: Response | null = null;
        for (let n = 0; n < 5 && !(res && res.status === 201); n++) {
          try {
            res = await fetch(`/frames/${String(f).padStart(5, '0')}.jpg`, { method: 'PUT', body: blob });
          } catch {
            await new Promise(r => setTimeout(r, 300 * (n + 1)));
          }
        }
        if (!res || res.status !== 201) throw new Error('frame upload failed — is Start studio.cmd still running?');
      }
      render.done = f + 1;
      const el = (performance.now() - started) / 1000;
      onProgress?.({ done: f + 1, total, elapsed: el, left: (el / (f + 1)) * (total - f - 1) });
    }
    onProgress?.({ done: total, total, encoding: true });
    if (master) {
      streaming = false;
      const r = await serverJson<{ path?: string; delivery?: string; delivery_error?: string }>(
        await fetch('/master/finish', { method: 'POST', body: JSON.stringify({ delivery: true }) }),
      );
      render.file = r.path;
      render.delivery = r.delivery;
      if (r.delivery_error) throw new Error('the master is done, but the MP4 copy failed: ' + r.delivery_error);
    } else {
      const r = await serverJson<{ path?: string }>(
        await fetch('/encode', { method: 'POST', body: JSON.stringify({ t0, t1, fps, name }) }),
      );
      render.file = r.path;
    }
    render.status = 'done';
  } catch (e) {
    render.status = 'error: ' + errMsg(e);
    if (streaming) await fetch('/master/abort', { method: 'POST' }).catch(() => {});
  }
  if (master) E.setOutput16(false);
  E.setSize(was[0], was[1]);
  RT.rendering = false;
  RT.needDraw = true;
  return render;
}

declare global {
  interface Window {
    __studio3?: Runtime;
  }
}
RT.renderApi = { renderRange, measureRender, presets: RENDER_PRESETS };
// oxlint-disable-next-line no-underscore-dangle -- debug handle used by automated checks
window.__studio3 = RT;
