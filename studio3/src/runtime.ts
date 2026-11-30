import { compile, type Compiled } from './model/derive.ts';
import { createEngine, NMAX, type Engine } from './engine/engine.ts';
import { drawFrame, type FrameOptions } from './engine/frame.ts';
import {
  createTargets,
  setMedia,
  setTargetVariant,
  forgetVideos,
  videoTime,
  videoRate,
  type Targets,
} from './engine/bridge.ts';
import { useStudio, usePlay, type PlayState, type Quality } from './store.ts';
import { DUR, SONG, barT, clamp, fadeOutGain, fadeOutSpan } from './model/song.ts';
import type { Format, Project, Variant } from './model/types.ts';
import { PHONE, formatPreset } from './model/project.ts';
import { errMsg } from './util.ts';

export interface RenderState {
  done: number;
  total: number;
  status: string;
  stop: boolean;
  file?: string;
  delivery?: string;
}
export interface RenderProgress {
  done: number;
  total: number;
  elapsed?: number;
  left?: number;
  encoding?: boolean;
}
export interface RenderOptions {
  fps: number;
  sub: number;
  w: number;
  h: number;
  count: number;
  passes?: number;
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
  fps: number;
  render: RenderState | null;
  interactUntil: number;
  draftShown: boolean;
  drawAt(t: number, opts?: FrameOptions): void;
  still(t: number, n: number, opts?: FrameOptions & { w?: number; h?: number }): Promise<number>;
  store: typeof useStudio;
  play: typeof usePlay;
  renderApi?: { renderRange: typeof renderRange; measureRender: typeof measureRender; presets: typeof renderPresets };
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
  drawAt(t, opts = {}) {
    if (RT.E && RT.C && RT.T) drawFrame(RT.E, RT.C, RT.T.TG, t, { sub: 1, count: NMAX / 2, fps: 30, ...opts });
  },
  async still(t, n, { w, h, ...opts } = {}) {
    const E = RT.E,
      canvas = RT.canvas;
    if (!E || !canvas) return 0;
    const half = halfSize(currentFormat()),
      giveBack = borrowEngine(E, w ?? half[0], h ?? half[1]);
    await seekVideos(t);
    RT.drawAt(t, opts);
    E.sync();
    const blob = await jpegOf(canvas, 0.92);
    const r = await fetch(framePath(n), { method: 'PUT', body: blob });
    giveBack();
    return r.status;
  },
  store: useStudio,
  play: usePlay,
};
export const QUALITY: Record<Quality, number> = { 1: NMAX / 4, 2: NMAX / 2, 4: NMAX };

const currentFormat = (): Format => useStudio.getState().project?.format ?? PHONE;
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
export function previewSize(f: Format): [number, number] {
  const k = Math.sqrt((540 * 960) / (f.w * f.h));
  return [even(f.w * k), even(f.h * k)];
}
const halfSize = (f: Format): [number, number] => [even(f.w / 2), even(f.h / 2)];
function sizePreview(E: Engine, f: Format) {
  const [w, h] = previewSize(f);
  if (E.size[0] !== w || E.size[1] !== h) {
    E.setSize(w, h);
    RT.needDraw = true;
  }
}

function borrowEngine(E: Engine, w: number, h: number): () => void {
  RT.rendering = true;
  E.setSize(w, h);
  return () => {
    sizePreview(E, currentFormat());
    RT.rendering = false;
    RT.needDraw = true;
  };
}

export async function startRuntime(canvas: HTMLCanvasElement, audio: HTMLAudioElement) {
  RT.canvas = canvas;
  RT.audio = audio;
  const E = createEngine(canvas);
  sizePreview(E, currentFormat());
  RT.E = E;
  RT.T = createTargets(E, s => useStudio.getState().setStatus(s));
  syncProject(true);
  recompileOnEdits();
  useStudio.subscribe((s, prev) => {
    if (s.media !== prev.media) {
      setMedia(s.media);
    }
  });
  requestAnimationFrame(loop);
}

const COMPILE_EVERY_MS = 90;
function recompileOnEdits() {
  let compileQueued = false,
    lastCompileAt = 0;
  useStudio.subscribe(s => {
    if (s.project === RT.lastProject) return;
    const inBurst = performance.now() < RT.interactUntil;
    markInteraction();
    if (compileQueued) return;
    compileQueued = true;
    const compileNow = () => {
      compileQueued = false;
      lastCompileAt = performance.now();
      syncProject();
    };
    const wait = inBurst ? COMPILE_EVERY_MS - (performance.now() - lastCompileAt) : 0;
    if (wait > 0) setTimeout(() => requestAnimationFrame(compileNow), wait);
    else requestAnimationFrame(compileNow);
  });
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
  if (RT.E && !RT.rendering) sizePreview(RT.E, p.format);
  RT.C = compile(p, force ? null : RT.C);
  RT.needDraw = true;
  const ids = new Set(clipSubjects(p));
  if (p.emitters.some(e => e.type === 'logo' && e.enabled !== false)) ids.add('logo');
  if ([...ids].some(id => !T.TG[id]))
    void T.ensureAll([...ids]).then(() => {
      RT.needDraw = true;
    });
}
const clipSubjects = (p: Project) => ['nebula', ...p.clips.map(c => c.subject)];

export const invalidateMedia = (ids: string[]) => {
  forgetVideos(ids);
  RT.T?.drop(ids);
  syncProject(true);
};

const DRAFT_COUNT = NMAX / 8,
  REFINE_MS = 150;
export const markInteraction = () => {
  RT.interactUntil = performance.now() + REFINE_MS;
  RT.needDraw = true;
};
function loop() {
  const play = usePlay.getState();
  if (play.playing && RT.audio) followAudio(play, RT.audio);
  const interacting = !play.playing && performance.now() < RT.interactUntil;
  if (!interacting && RT.draftShown) RT.needDraw = true;
  if (play.playing || RT.needDraw) drawPreview(interacting);
  requestAnimationFrame(loop);
}
function followAudio(play: PlayState, audio: HTMLAudioElement) {
  const t = audio.currentTime,
    scene = useStudio.getState().project?.scene;
  play.setT(t);
  audio.volume = scene ? fadeOutGain(scene.fadeStart, scene.fadeLen, t) : 1;
  const span = useStudio.getState().view.loop;
  if (span) {
    const a = Math.max(0, barT(span.a)),
      b = Math.min(DUR - 0.02, barT(span.b));
    if (t >= b || t < a - 0.25) {
      audio.currentTime = a;
      play.setT(a);
      return;
    }
  }
  if (audio.ended || t >= DUR - 0.02) setPlaying(false);
}
function drawPreview(interacting: boolean) {
  const { E, T, C } = RT;
  if (!E || !T || !C || RT.rendering) return;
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
  countPreviewFrame();
}

let meterFrames = 0,
  meterSince = performance.now();
function countPreviewFrame() {
  meterFrames++;
  const now = performance.now();
  if (now - meterSince > 1000) {
    RT.fps = Math.round((meterFrames * 1000) / (now - meterSince));
    meterFrames = 0;
    meterSince = now;
  }
}

usePlay.subscribe((s, prev) => {
  if (s.t === prev.t) return;
  if (s.playing) RT.needDraw = true;
  else markInteraction();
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
    if (RT.T) pauseAllVideos(RT.T);
    RT.needDraw = true;
  }
}
export function seek(t: number) {
  const play = usePlay.getState();
  play.setT(t);
  if (play.playing && RT.audio) RT.audio.currentTime = clamp(t, 0, DUR - 0.01);
  RT.needDraw = true;
}

function shownSubjects(C: Compiled, t: number) {
  const S = C.stateAt(t);
  return new Set([S.a, S.b]);
}
function pauseAllVideos(T: Targets) {
  for (const g of Object.values(T.TG)) {
    if (g.video) g.video.el.pause();
  }
}
function previewVideos(t: number, E: Engine, T: Targets, C: Compiled) {
  const on = shownSubjects(C, t),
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
    if (playing) playVideoAlong(el, vt, videoRate(C, media, id, t));
    else holdVideoAt(el, vt);
    E.updateVideo(g);
  }
}
function playVideoAlong(el: HTMLVideoElement, vt: number, rate: number) {
  if (rate > 0.05) {
    el.playbackRate = clamp(rate, 0.25, 4);
    if (el.paused) el.play().catch(() => {});
    if (Math.abs(el.currentTime - vt) > 0.3 && !el.seeking) el.currentTime = vt;
  } else {
    if (!el.paused) el.pause();
    if (!el.seeking) el.currentTime = vt;
  }
}
function holdVideoAt(el: HTMLVideoElement, vt: number) {
  if (!el.paused) el.pause();
  if (Math.abs(el.currentTime - vt) > 0.02 && !el.seeking) el.currentTime = vt;
}
async function seekVideos(t: number) {
  const { E, T, C } = RT;
  if (!E || !T || !C) return;
  const media = useStudio.getState().media;
  for (const id of shownSubjects(C, t)) {
    const g = T.TG[id];
    if (!g || !g.video) continue;
    const el = g.video.el,
      vt = videoTime(C, media, id, t);
    if (Math.abs(el.currentTime - vt) > 1 / 240 || el.readyState < 2) await seekVideoTo(el, vt);
    E.updateVideo(g);
  }
}
const seekVideoTo = (el: HTMLVideoElement, vt: number) =>
  new Promise<void>(res => {
    const done = () => res();
    el.addEventListener('seeked', done, { once: true });
    el.currentTime = vt;
    setTimeout(done, 4000);
  });

const DESTINATION: Record<string, string> = {
  phone: 'Reels, TikTok, Shorts',
  phone4k: 'Reels, TikTok, Shorts',
  desktop: 'YouTube',
  desktop4k: 'YouTube 4K',
  square: 'Instagram feed',
  portrait: 'Instagram feed',
  cinema: 'Cinema screen',
};
export function renderPresets(f: Format) {
  const [dw, dh] = halfSize(f),
    full = `${f.w}×${f.h}`,
    dest = DESTINATION[formatPreset(f) ?? ''] ?? 'sharing';
  return {
    draft: { label: `Quick check · ${dw}×${dh} · 30 fps`, fps: 30, sub: 1, w: dw, h: dh, count: NMAX / 2, passes: 1 },
    final: {
      label: `For ${dest} · ${full} · 60 fps MP4`,
      fps: 60,
      sub: 3,
      w: f.w,
      h: f.h,
      count: NMAX,
      passes: 4,
    },
    master: {
      label: `Master for editing · ${full} · ProRes 10-bit + MP4`,
      fps: 60,
      sub: 3,
      w: f.w,
      h: f.h,
      count: NMAX,
      passes: 8,
      output: 'prores',
    },
  } satisfies Record<string, RenderPreset>;
}
export type RenderPresetName = keyof ReturnType<typeof renderPresets>;
export const masterBytes = (frames: number, w: number, h: number) => frames * 0.95e6 * ((w * h) / (1080 * 1920));

const serverJson = async <T>(res: Response): Promise<T> => {
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok || j.error) throw new Error(j.error || `the studio server answered ${res.status}`);
  return j;
};
const framePath = (n: number) => `/frames/${String(n).padStart(5, '0')}.jpg`;
const jpegOf = async (canvas: HTMLCanvasElement, quality: number) =>
  (await fetch(canvas.toDataURL('image/jpeg', quality))).blob();
async function uploadJpegFrame(f: number, blob: Blob) {
  let res: Response | null = null;
  for (let n = 0; n < 5 && !(res && res.status === 201); n++) {
    try {
      res = await fetch(framePath(f), { method: 'PUT', body: blob });
    } catch {
      await new Promise(r => setTimeout(r, 300 * (n + 1)));
    }
  }
  if (!res || res.status !== 201) throw new Error('frame upload failed — is Start studio.cmd still running?');
}

export async function measureRender(opts: RenderOptions, t: number): Promise<number | null> {
  const { E, T, C, canvas } = RT;
  if (RT.rendering || !E || !T || !C || !canvas) return null;
  setPlaying(false);
  const giveBack = borrowEngine(E, opts.w, opts.h);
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
    giveBack();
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
  const { fps, sub, w, h, count, name, passes = 1, output = 'h264' } = opts,
    master = output === 'prores',
    total = Math.round((t1 - t0) * fps),
    started = performance.now(),
    render: RenderState = { done: 0, total, status: 'running', stop: false };
  RT.render = render;
  const giveBack = borrowEngine(E, w, h);
  if (master) E.setOutput16(true);
  let streaming = false;
  const fade = fadeOutSpan(C0.P.scene.fadeStart, C0.P.scene.fadeLen) ?? undefined;
  try {
    await T.ensureAll([...new Set(clipSubjects(C0.P))]);
    if (master) {
      await serverJson(
        await fetch('/master/start', {
          method: 'POST',
          body: JSON.stringify({ w, h, fps, t0, t1, name, fade, song: SONG.id }),
        }),
      );
      streaming = true;
    } else await serverJson(await fetch('/clear', { method: 'POST' }));
    for (let f = 0; f < total; f++) {
      if (render.stop) throw new Error('stopped');
      const t = t0 + f / fps,
        C = RT.C ?? C0;
      await seekVideos(t);
      drawFrame(E, C, T.TG, t, { sub, count, fps, passes });
      if (master) {
        await serverJson(await fetch('/master/frame', { method: 'PUT', body: new Blob([E.readFrame16()]) }));
      } else await uploadJpegFrame(f, await jpegOf(canvas, 0.94));
      render.done = f + 1;
      onProgress?.(progressAfter(f + 1, total, started));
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
        await fetch('/encode', { method: 'POST', body: JSON.stringify({ t0, t1, fps, name, fade, song: SONG.id }) }),
      );
      render.file = r.path;
    }
    render.status = 'done';
  } catch (e) {
    render.status = 'error: ' + errMsg(e);
    if (streaming) await fetch('/master/abort', { method: 'POST' }).catch(() => {});
  }
  if (master) E.setOutput16(false);
  giveBack();
  return render;
}
function progressAfter(done: number, total: number, started: number): RenderProgress {
  const elapsed = (performance.now() - started) / 1000;
  return { done, total, elapsed, left: (elapsed / done) * (total - done) };
}

declare global {
  interface Window {
    __studio3?: Runtime;
  }
}
RT.renderApi = { renderRange, measureRender, presets: renderPresets };
// oxlint-disable-next-line no-underscore-dangle -- debug handle used by automated checks
window.__studio3 = RT;
