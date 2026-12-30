import { QueryObserver } from '@tanstack/react-query';
import { compile, type Compiled } from './model/derive.ts';
import { createEngine, type Engine } from './engine/engine.ts';
import { drawFrame, type FrameOptions } from './engine/frame.ts';
import {
  createTargets,
  setMedia,
  setTargetAccent,
  forgetVideos,
  videoTime,
  videoRate,
  type Targets,
} from './engine/bridge.ts';
import { useStudio, usePlay, type PlayState } from './store.ts';
import { DUR, SONG, barT, clamp, fadeOutGain, fadeOutSpan, tBar } from './model/song.ts';
import type { Clip, Format, MediaItem, Project } from './model/types.ts';
import { formatPreset } from './model/project.ts';
import { isElementSubject, LOGO_EMITTER_SUBJECT, usesMedia } from './model/elements.ts';
import { queryClient } from './server/client.ts';
import { mediaNow, mediaQuery } from './server/media.ts';
import { request, withJson } from './server/request.ts';
import { errMsg } from './util.ts';
import { followDepthJobs } from './app/depthJobs.ts';
import { notices, reportProblem } from './app/notices.ts';
import {
  BASE_PARTICLES,
  COMPILE_EVERY_MS,
  DRAFT_PARTICLES,
  FORMAT_DESTINATIONS,
  MAX_PARTICLES,
  PARTICLES_PER_QUALITY,
  PHONE_FORMAT,
  QUICK_CHECK_PARTICLES,
  PRORES_BYTES_PER_PHONE_FRAME,
  REFINE_MS,
  SERVER,
  VIDEO_SEEK_TIMEOUT_MS,
  VIDEO_SEEK_TOLERANCE,
} from './constants.ts';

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
interface RenderOptions {
  fps: number;
  sub: number;
  w: number;
  h: number;
  count: number;
  passes?: number;
  output?: 'h264' | 'prores';
  name?: string;
}
interface RenderPreset extends RenderOptions {
  label: string;
}
interface Runtime {
  engine: Engine | null;
  targets: Targets | null;
  compiled: Compiled | null;
  readonly canvas: HTMLCanvasElement;
  readonly audio: HTMLAudioElement;
  rendering: boolean;
  needDraw: boolean;
  lastProject: Project | null;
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

export const runtime: Runtime = {
  engine: null,
  targets: null,
  compiled: null,
  canvas: document.createElement('canvas'),
  audio: new Audio(),
  rendering: false,
  needDraw: true,
  lastProject: null,
  fps: 0,
  render: null,
  interactUntil: 0,
  draftShown: false,
  drawAt(t, opts = {}) {
    if (runtime.engine && runtime.compiled && runtime.targets)
      drawFrame(runtime.engine, runtime.compiled, runtime.targets.gpuTargets, t, {
        sub: 1,
        count: BASE_PARTICLES / 2,
        fps: 30,
        ...opts,
      });
  },
  async still(t, n, { w, h, ...opts } = {}) {
    const { engine, canvas } = runtime;
    if (!engine || runtime.rendering) return 0;
    const half = halfSize(currentFormat());
    const giveBack = borrowEngine(engine, w ?? half[0], h ?? half[1]);
    try {
      await seekVideos(t);
      runtime.drawAt(t, opts);
      engine.sync();
      const blob = await jpegOf(canvas, 0.92);
      const r = await fetch(framePath(n), { method: 'PUT', body: blob });
      return r.status;
    } finally {
      giveBack();
    }
  },
  store: useStudio,
  play: usePlay,
};

const SONG_PROBLEM = 'The song cannot be played';
const currentFormat = (): Format => useStudio.getState().project?.format ?? PHONE_FORMAT;
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
function previewSize(f: Format): [number, number] {
  const k = Math.sqrt((540 * 960) / (f.w * f.h));
  return [even(f.w * k), even(f.h * k)];
}
const halfSize = (f: Format): [number, number] => [even(f.w / 2), even(f.h / 2)];
function sizePreview(engine: Engine, f: Format) {
  const [w, h] = previewSize(f);
  if (engine.size[0] !== w || engine.size[1] !== h) {
    engine.setSize(w, h);
    runtime.needDraw = true;
  }
}

function borrowEngine(engine: Engine, w: number, h: number): () => void {
  runtime.rendering = true;
  engine.setSize(w, h);
  return () => {
    sizePreview(engine, currentFormat());
    runtime.rendering = false;
    runtime.needDraw = true;
  };
}

function startRuntime() {
  const engine = createEngine(runtime.canvas);
  sizePreview(engine, currentFormat());
  runtime.engine = engine;
  const { setStatus, setUnreadable } = useStudio.getState();
  runtime.targets = createTargets(engine, {
    onStatus: setStatus,
    onUnreadable: setUnreadable,
    onBuilt: () => {
      runtime.needDraw = true;
    },
  });
  enterOpenProject();
  recompileOnEdits();
  followMedia();
  followDepthJobs(invalidateMedia);
  requestAnimationFrame(loop);
}

export function showPreviewIn(place: HTMLElement) {
  place.append(runtime.canvas);
  try {
    if (!runtime.engine) startRuntime();
  } catch (e) {
    useStudio.getState().setError(`The preview cannot start: ${errMsg(e)}`);
  }
  runtime.needDraw = true;
  return () => runtime.canvas.remove();
}

function followMedia() {
  let known = mediaNow();
  new QueryObserver(queryClient, mediaQuery).subscribe(({ data: media = known }) => {
    if (media === known) return;
    const cameOrWent = [...onlyIn(media, known), ...onlyIn(known, media)];
    known = media;
    setMedia(media);
    if (cameOrWent.length) invalidateMedia(cameOrWent);
  });
}

function enterOpenProject() {
  const project = useStudio.getState().project;
  if (!project) return;
  if (runtime.audio.getAttribute('src') !== SONG.audio) {
    runtime.audio.src = SONG.audio;
    notices.close(SONG_PROBLEM);
  }
  if (runtime.targets) forgetVideos(runtime.targets.keepOnly(subjectsOf(project)));
  syncProject(true);
}

function recompileOnEdits() {
  let compileQueued = false;
  let lastCompileAt = 0;
  useStudio.subscribe((s, prev) => {
    if (s.opening !== prev.opening) {
      enterOpenProject();
      return;
    }
    if (!s.project || s.project === runtime.lastProject) return;
    const inBurst = performance.now() < runtime.interactUntil;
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

function syncProject(force = false) {
  const p = useStudio.getState().project;
  const targets = runtime.targets;
  if (!p || !targets || (!force && p === runtime.lastProject)) return;
  setMedia(mediaNow());
  setTargetAccent(p.meta.accent.rgb);
  const recoloured = runtime.lastProject?.meta.accent.hex !== p.meta.accent.hex;
  runtime.lastProject = p;
  if (runtime.engine && !runtime.rendering) sizePreview(runtime.engine, p.format);
  runtime.compiled = compile(p, force ? null : runtime.compiled);
  runtime.needDraw = true;
  const ids = subjectsOf(p);
  targets.drop(Object.keys(targets.gpuTargets).filter(id => isElementSubject(id) && (recoloured || !ids.has(id))));
  void targets.ensureAll(fromPlayhead(p, [...ids]));
}
const clipSubjects = (p: Project) => ['nebula', ...p.clips.map(c => c.subject)];
function subjectsOf(p: Project) {
  const drawsLogo = p.emitters.some(e => e.type === 'logo' && e.enabled !== false);
  return new Set(drawsLogo ? [...clipSubjects(p), LOGO_EMITTER_SUBJECT] : clipSubjects(p));
}
function fromPlayhead(p: Project, subjects: string[]) {
  const bar = tBar(usePlay.getState().t);
  const barsAway = ({ start, end }: Clip) => Math.max(start - bar, bar - end, 0);
  const nearest = (subject: string) =>
    Math.min(...p.clips.filter(clip => clip.subject === subject).map(barsAway), Number.MAX_VALUE);
  return subjects.sort((a, b) => nearest(a) - nearest(b));
}

const onlyIn = (media: MediaItem[], other: MediaItem[]) =>
  media.filter(item => !other.some(entry => entry.id === item.id)).map(item => item.id);

const invalidateMedia = (ids: string[]) => {
  forgetVideos(ids);
  const targets = runtime.targets;
  const project = useStudio.getState().project;
  if (targets && project) targets.drop([...subjectsOf(project)].filter(subject => usesMedia(subject, ids)));
  syncProject(true);
};

const markInteraction = () => {
  runtime.interactUntil = performance.now() + REFINE_MS;
  runtime.needDraw = true;
};
function loop() {
  const play = usePlay.getState();
  if (play.playing) followAudio(play, runtime.audio);
  const interacting = !play.playing && performance.now() < runtime.interactUntil;
  if (!interacting && runtime.draftShown) runtime.needDraw = true;
  if (runtime.canvas.isConnected && (play.playing || runtime.needDraw)) drawPreview(interacting);
  requestAnimationFrame(loop);
}
function followAudio(play: PlayState, audio: HTMLAudioElement) {
  const t = audio.currentTime;
  const scene = useStudio.getState().project?.scene;
  play.setT(t);
  audio.volume = scene ? fadeOutGain(scene.fadeStart, scene.fadeLen, t) : 1;
  const span = useStudio.getState().view.loop;
  if (span) {
    const a = Math.max(0, barT(span.a));
    const b = Math.min(DUR - 0.02, barT(span.b));
    if (t >= b || t < a - 0.25) {
      audio.currentTime = a;
      play.setT(a);
      return;
    }
  }
  if (audio.ended || t >= DUR - 0.02) setPlaying(false);
}
function drawPreview(interacting: boolean) {
  const { engine, targets, compiled } = runtime;
  if (!engine || !targets || !compiled || runtime.rendering) return;
  runtime.needDraw = false;
  const play = usePlay.getState();
  const t = play.t;
  const full = PARTICLES_PER_QUALITY[useStudio.getState().view.quality] || BASE_PARTICLES / 4;
  const final = renderPresets(currentFormat()).final;
  const seeking = previewVideos(t, engine, targets, compiled);
  try {
    drawFrame(
      engine,
      compiled,
      targets.gpuTargets,
      t,
      interacting
        ? { count: Math.min(full, DRAFT_PARTICLES), sub: 1, fps: 60, still: true }
        : play.playing || seeking
          ? { count: full, sub: 1, fps: 60 }
          : { count: final.count, sub: final.sub, fps: final.fps, passes: final.passes },
    );
    runtime.draftShown = interacting || seeking;
  } catch (e) {
    useStudio.getState().setError(errMsg(e));
  }
  countPreviewFrame();
}

let meterFrames = 0;
let meterSince = performance.now();
function countPreviewFrame() {
  meterFrames++;
  const now = performance.now();
  if (now - meterSince > 1000) {
    runtime.fps = Math.round((meterFrames * 1000) / (now - meterSince));
    meterFrames = 0;
    meterSince = now;
  }
}

usePlay.subscribe((s, prev) => {
  if (s.t === prev.t) return;
  if (s.playing) runtime.needDraw = true;
  else markInteraction();
});
export function setPlaying(on: boolean) {
  const play = usePlay.getState();
  const audio = runtime.audio;
  if (on === play.playing) return;
  if (on) {
    audio.currentTime = play.t;
    audio
      .play()
      .then(() => play.setPlaying(true))
      .catch((e: unknown) => {
        play.setPlaying(false);
        if (audio.error)
          reportProblem(SONG_PROBLEM, `${SONG.name}: its audio file is missing or damaged.`, { kind: 'song-silent' });
        else if (!(e instanceof DOMException && e.name === 'AbortError')) reportProblem(SONG_PROBLEM, errMsg(e));
      });
    play.setPlaying(true);
  } else {
    audio.pause();
    play.setPlaying(false);
    if (runtime.targets) pauseAllVideos(runtime.targets);
    runtime.needDraw = true;
  }
}
export function seek(t: number) {
  const play = usePlay.getState();
  play.setT(t);
  if (play.playing) runtime.audio.currentTime = clamp(t, 0, DUR - 0.01);
  runtime.needDraw = true;
}

function shownSubjects(compiled: Compiled, t: number) {
  const frameState = compiled.stateAt(t);
  return new Set([frameState.a, frameState.b]);
}
function pauseAllVideos(targets: Targets) {
  for (const g of Object.values(targets.gpuTargets)) {
    if (g.video) g.video.el.pause();
  }
}
function previewVideos(t: number, engine: Engine, targets: Targets, compiled: Compiled): boolean {
  let seeking = false;
  const on = shownSubjects(compiled, t);
  const media = mediaNow();
  const playing = usePlay.getState().playing;
  for (const id in targets.gpuTargets) {
    const g = targets.gpuTargets[id];
    if (!g.video) continue;
    const el = g.video.el;
    if (!on.has(id)) {
      if (!el.paused) el.pause();
      continue;
    }
    const vt = videoTime(compiled, media, id, t);
    if (playing) playVideoAlong(el, vt, videoRate(compiled, media, id, t));
    else if (holdVideoAt(el, vt)) seeking = true;
    engine.updateVideo(g);
  }
  return seeking;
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
function holdVideoAt(el: HTMLVideoElement, vt: number): boolean {
  if (!el.paused) el.pause();
  const target = Math.min(vt, el.duration || vt);
  if (Math.abs(el.currentTime - target) > 0.02 && !el.seeking) el.currentTime = target;
  return el.seeking;
}
async function seekVideos(t: number) {
  const { engine, targets, compiled } = runtime;
  if (!engine || !targets || !compiled) return;
  const media = mediaNow();
  const showFrame = async (id: string) => {
    const el = targets.gpuTargets[id]?.video?.el;
    if (!el) return;
    const vt = videoTime(compiled, media, id, t);
    if (!isVideoAt(el, vt)) await seekVideoTo(el, vt);
    engine.updateVideo(targets.gpuTargets[id]);
  };
  await Promise.all([...shownSubjects(compiled, t)].map(showFrame));
}
const missingSubjects = (t: number): string[] => {
  const { targets, compiled } = runtime;
  return targets && compiled ? [...shownSubjects(compiled, t)].filter(id => !targets.gpuTargets[id]) : [];
};
async function prepareFrame(t: number) {
  const missing = missingSubjects(t);
  if (missing.length) await runtime.targets?.ensureAll(missing);
  await seekVideos(t);
}
const isVideoAt = (el: HTMLVideoElement, vt: number) =>
  !el.seeking && el.readyState >= 2 && Math.abs(el.currentTime - vt) <= VIDEO_SEEK_TOLERANCE;
const seekVideoTo = (el: HTMLVideoElement, vt: number) =>
  new Promise<void>(resolve => {
    const finish = () => {
      clearTimeout(timer);
      el.removeEventListener('seeked', landed);
      resolve();
    };
    const landed = () => {
      if (!el.seeking) finish();
    };
    const timer = setTimeout(finish, VIDEO_SEEK_TIMEOUT_MS);
    el.addEventListener('seeked', landed);
    el.currentTime = vt;
  });

export function renderPresets(f: Format) {
  const [dw, dh] = halfSize(f);
  const full = `${f.w}×${f.h}`;
  const dest = FORMAT_DESTINATIONS[formatPreset(f) ?? ''] ?? 'sharing';
  return {
    draft: {
      label: `Quick check · ${dw}×${dh} · 30 fps`,
      fps: 30,
      sub: 1,
      w: dw,
      h: dh,
      count: QUICK_CHECK_PARTICLES,
      passes: 1,
    },
    final: {
      label: `For ${dest} · ${full} · 60 fps MP4`,
      fps: 60,
      sub: 1,
      w: f.w,
      h: f.h,
      count: MAX_PARTICLES,
      passes: 4,
    },
    master: {
      label: `Master for editing · ${full} · ProRes 10-bit + MP4`,
      fps: 60,
      sub: 3,
      w: f.w,
      h: f.h,
      count: MAX_PARTICLES,
      passes: 8,
      output: 'prores',
    },
  } satisfies Record<string, RenderPreset>;
}
export type RenderPresetName = keyof ReturnType<typeof renderPresets>;
export const masterBytes = (frames: number, w: number, h: number) =>
  frames * PRORES_BYTES_PER_PHONE_FRAME * ((w * h) / (PHONE_FORMAT.w * PHONE_FORMAT.h));

const framePath = (n: number) => `${SERVER.frames}/${String(n).padStart(5, '0')}.jpg`;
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
  const { engine, targets, compiled } = runtime;
  if (runtime.rendering || !engine || !targets || !compiled) return null;
  setPlaying(false);
  const giveBack = borrowEngine(engine, opts.w, opts.h);
  try {
    await seekVideos(t);
    const frame = () => {
      drawFrame(engine, compiled, targets.gpuTargets, t, {
        sub: opts.sub,
        count: opts.count,
        fps: opts.fps,
        passes: opts.passes,
      });
      engine.sync();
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
  const { engine, targets, canvas, compiled: C0 } = runtime;
  if (runtime.rendering || !engine || !targets || !C0) return null;
  setPlaying(false);
  const { fps, sub, w, h, count, name, passes = 1, output = 'h264' } = opts;
  const master = output === 'prores';
  const total = Math.round((t1 - t0) * fps);
  const started = performance.now();
  const render: RenderState = { done: 0, total, status: 'running', stop: false };
  runtime.render = render;
  const giveBack = borrowEngine(engine, w, h);
  if (master) engine.setOutput16(true);
  let streaming = false;
  const fade = fadeOutSpan(C0.project.scene.fadeStart, C0.project.scene.fadeLen) ?? undefined;
  try {
    await targets.ensureAll([...new Set(clipSubjects(C0.project))]);
    if (master) {
      await request(SERVER.masterStart, withJson('POST', { w, h, fps, t0, t1, name, fade, song: SONG.id }));
      streaming = true;
    } else await request(SERVER.clearFrames, { method: 'POST' });
    for (let f = 0; f < total; f++) {
      if (render.stop) throw new Error('stopped');
      const t = t0 + f / fps;
      await prepareFrame(t);
      const compiled = runtime.compiled ?? C0;
      drawFrame(engine, compiled, targets.gpuTargets, t, { sub, count, fps, passes });
      if (engine.gl.isContextLost())
        throw new Error('the GPU reset (WebGL context lost): reload the studio and render again');
      if (master) {
        await request(SERVER.masterFrame, { method: 'PUT', body: new Blob([engine.readFrame16()]) });
      } else await uploadJpegFrame(f, await jpegOf(canvas, 0.94));
      render.done = f + 1;
      onProgress?.(progressAfter(f + 1, total, started));
    }
    onProgress?.({ done: total, total, encoding: true });
    if (master) {
      streaming = false;
      const r = await request<{ path?: string; delivery?: string; delivery_error?: string }>(
        SERVER.masterFinish,
        withJson('POST', { delivery: true }),
      );
      render.file = r.path;
      render.delivery = r.delivery;
      if (r.delivery_error) throw new Error('the master is done, but the MP4 copy failed: ' + r.delivery_error);
    } else {
      const r = await request<{ path?: string }>(
        SERVER.encode,
        withJson('POST', { t0, t1, fps, name, fade, song: SONG.id }),
      );
      render.file = r.path;
    }
    render.status = 'done';
  } catch (e) {
    render.status = 'error: ' + errMsg(e);
    if (streaming) await fetch(SERVER.masterAbort, { method: 'POST' }).catch(() => {});
  }
  if (master) engine.setOutput16(false);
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
runtime.renderApi = { renderRange, measureRender, presets: renderPresets };
// oxlint-disable-next-line no-underscore-dangle
window.__studio3 = runtime;
