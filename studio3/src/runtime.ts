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
import { useStudio, usePlay, type PlayState, type Quality } from './store.ts';
import { DUR, SONG, barT, clamp, fadeOutGain, fadeOutSpan } from './model/song.ts';
import type { Format, Project, Variant } from './model/types.ts';
import { PHONE, formatPreset } from './model/project.ts';
import { errMsg } from './util.ts';

/* ---------- types ---------- */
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
  /** the particle engine */
  E: Engine | null;
  /** particle targets per subject */
  T: Targets | null;
  /** the compiled project */
  C: Compiled | null;
  canvas: HTMLCanvasElement | null;
  audio: HTMLAudioElement | null;
  /** a still, a measurement or a render has the engine: the preview loop stays off it */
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
  renderApi?: { renderRange: typeof renderRange; measureRender: typeof measureRender; presets: typeof renderPresets };
}

/* ---------- the runtime handle ---------- */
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

/* ---------- frame sizes ---------- */
/** the edit's output frame (the film's own 1080×1920 until a project is loaded) */
const currentFormat = (): Format => useStudio.getState().project?.format ?? PHONE;
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
/** the preview canvas for a format: about as many pixels as the original 540×960 preview, at the format's ratio */
export function previewSize(f: Format): [number, number] {
  const k = Math.sqrt((540 * 960) / (f.w * f.h));
  return [even(f.w * k), even(f.h * k)];
}
/** half the output size (drafts, stills) */
const halfSize = (f: Format): [number, number] => [even(f.w / 2), even(f.h / 2)];
/** put the preview canvas at the format's preview size (no-op when it already is) */
function sizePreview(E: Engine, f: Format) {
  const [w, h] = previewSize(f);
  if (E.size[0] !== w || E.size[1] !== h) {
    E.setSize(w, h);
    RT.needDraw = true;
  }
}

/** take the engine off the preview at w×h (stills, measurements, renders); call the result to give it back */
function borrowEngine(E: Engine, w: number, h: number): () => void {
  RT.rendering = true;
  E.setSize(w, h);
  return () => {
    sizePreview(E, currentFormat()); // the format may have changed meanwhile
    RT.rendering = false;
    RT.needDraw = true;
  };
}

/* ---------- start-up and project sync ---------- */
export async function startRuntime(canvas: HTMLCanvasElement, audio: HTMLAudioElement) {
  RT.canvas = canvas;
  RT.audio = audio;
  const E = createEngine(canvas);
  sizePreview(E, currentFormat());
  RT.E = E;
  await bootTargets();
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

/* edits arrive many times per frame while dragging: compile at most once per frame */
/* During a burst of edits (a drag), recompile at most every 90 ms so rebuilding motion tables never
   steals frames from the timeline; the first and the last edit of a drag always compile. */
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
  RT.C = compile(p, force ? null : RT.C); // reuses unchanged motion/emitter tables
  RT.needDraw = true;
  const ids = new Set(clipSubjects(p));
  if (p.emitters.some(e => e.type === 'logo' && e.enabled !== false)) ids.add('logo');
  if ([...ids].some(id => !T.TG[id]))
    void T.ensureAll([...ids]).then(() => {
      RT.needDraw = true;
    });
}
/** the particle subjects the clips need (the nebula always) */
const clipSubjects = (p: Project) => ['nebula', ...p.clips.map(c => c.subject)];

/** rebuild these subjects from their files (new depth map or RGB-D clip, removed media) */
export const invalidateMedia = (ids: string[]) => {
  forgetVideos(ids);
  RT.T?.drop(ids);
  syncProject(true);
};

/* ---------- preview loop ---------- */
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
  if (play.playing && RT.audio) followAudio(play, RT.audio);
  // `play` is the snapshot from the start of this frame, even if followAudio just stopped playback
  const interacting = !play.playing && performance.now() < RT.interactUntil;
  if (!interacting && RT.draftShown) RT.needDraw = true; // refine the last draft
  if (play.playing || RT.needDraw) drawPreview(interacting);
  requestAnimationFrame(loop);
}
/** while playing, the audio clock drives the playhead (and the song fade-out the volume); stop at the end of the song */
function followAudio(play: PlayState, audio: HTMLAudioElement) {
  const t = audio.currentTime,
    scene = useStudio.getState().project?.scene;
  play.setT(t);
  audio.volume = scene ? fadeOutGain(scene.fadeStart, scene.fadeLen, t) : 1;
  /* looping a clip or section: jump back to its start at its end */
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

/* preview fps meter (RT.fps): frames drawn since `meterSince`, published about once a second */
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

/* ---------- playback ---------- */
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

/* ---------- video sync ---------- */
/** the subjects on screen at t (the outgoing and incoming clip) */
function shownSubjects(C: Compiled, t: number) {
  const S = C.stateAt(t);
  return new Set([S.a, S.b]);
}
function pauseAllVideos(T: Targets) {
  for (const g of Object.values(T.TG)) {
    if (g.video) g.video.el.pause();
  }
}
/** preview: shown videos follow the playhead (at the clip's speed while playing), hidden ones pause */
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
/** playing: run the video at `rate`, re-syncing only when it drifts; near-zero speed holds the frame */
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
/** paused or scrubbing: show the exact frame */
function holdVideoAt(el: HTMLVideoElement, vt: number) {
  if (!el.paused) el.pause();
  if (Math.abs(el.currentTime - vt) > 0.02 && !el.seeking) el.currentTime = vt;
}
/** renders and stills: wait until every shown video sits on its frame for t */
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
/** seek and wait for 'seeked' (at most 4 s) */
const seekVideoTo = (el: HTMLVideoElement, vt: number) =>
  new Promise<void>(res => {
    const done = () => res();
    el.addEventListener('seeked', done, { once: true });
    el.currentTime = vt;
    setTimeout(done, 4000);
  });

/* ---------- render (frames → studio server → ffmpeg) ---------- */
/** where a format's final MP4 is usually going, for the render menu */
const DESTINATION: Record<string, string> = {
  phone: 'Reels, TikTok, Shorts',
  phone4k: 'Reels, TikTok, Shorts',
  desktop: 'YouTube',
  desktop4k: 'YouTube 4K',
  square: 'Instagram feed',
  portrait: 'Instagram feed',
  cinema: 'Cinema screen',
};
/** the render qualities for an output format: drafts at half size, final and master at full size */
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
/** what a master costs on disk: ProRes 422 HQ ≈ 0.95 MB per 1080×1920 frame */
export const masterBytes = (frames: number, w: number, h: number) => frames * 0.95e6 * ((w * h) / (1080 * 1920));

/* studio server I/O */
/** JSON from the studio server, or an error carrying its message */
const serverJson = async <T>(res: Response): Promise<T> => {
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok || j.error) throw new Error(j.error || `the studio server answered ${res.status}`);
  return j;
};
/** where frame n of a JPEG sequence goes on the studio server */
const framePath = (n: number) => `/frames/${String(n).padStart(5, '0')}.jpg`;
/** the canvas as a JPEG blob */
const jpegOf = async (canvas: HTMLCanvasElement, quality: number) =>
  (await fetch(canvas.toDataURL('image/jpeg', quality))).blob();
/** PUT one JPEG frame, retrying a few times while the server is busy or restarting */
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

/** seconds one frame of these settings takes on this machine (renders two frames at t; the first warms up) */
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

/* A render draws every frame of [t0, t1) off-screen and hands it to the studio server:
   h264 uploads JPEGs (/clear, /frames/*, /encode); a master streams 16-bit frames into ffmpeg
   (/master/start, /master/frame, /master/finish, or /master/abort on failure). */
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
  // the song fade-out, [start, length] in song seconds: the server ramps the render's audio down the same way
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
        C = RT.C ?? C0; // edits made while rendering apply from the next frame
      await seekVideos(t);
      drawFrame(E, C, T.TG, t, { sub, count, fps, passes });
      if (master) {
        // 16-bit frame straight into the master's ffmpeg. As a Blob: Chromium uploads a 12 MB typed-array body
        // 10-30x slower (0.4-1.2 s vs ~40 ms), and the Blob's copy frees the engine's reused array at once.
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
/** progress after `done` frames, with the time left extrapolated from the average so far */
function progressAfter(done: number, total: number, started: number): RenderProgress {
  const elapsed = (performance.now() - started) / 1000;
  return { done, total, elapsed, left: (elapsed / done) * (total - done) };
}

/* ---------- debug handle ---------- */
declare global {
  interface Window {
    __studio3?: Runtime;
  }
}
RT.renderApi = { renderRange, measureRender, presets: renderPresets };
// oxlint-disable-next-line no-underscore-dangle -- debug handle used by automated checks
window.__studio3 = RT;
