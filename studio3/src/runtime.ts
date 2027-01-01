import { QueryObserver } from '@tanstack/react-query';
import { create } from 'zustand';
import { compile, type Compiled, type CompiledClip } from './model/derive.ts';
import { createEngine, type Engine } from './engine/engine.ts';
import { drawFrame, finishFrame, type FrameOptions } from './engine/frame.ts';
import {
  createTargets,
  setMedia,
  setTargetAccent,
  setTargetFormat,
  forgetVideos,
  videoTime,
  videoRate,
  type Targets,
} from './engine/bridge.ts';
import { useStudio, usePlay, type PlayState } from './store.ts';
import { DUR, SONG, barT, clamp, fadeOutGain, fadeOutSpan, tBar } from './model/song.ts';
import { allClips } from './model/layers.ts';
import { standInsOf } from './model/media-ids.ts';
import type { Clip, Format, MediaItem, Project } from './model/types.ts';
import { formatPreset } from './model/project.ts';
import { isElementSubject, usesMedia } from './model/elements.ts';
import { queryClient } from './server/client.ts';
import { mediaNow, mediaQuery } from './server/media.ts';
import { startFrameUploads } from './server/frame-uploads.ts';
import { request, send, withJson } from './server/request.ts';
import { errMsg, even } from './util.ts';
import { hearClip, hushClip } from './clip-sound.ts';
import { sceneFilmAt } from './ray-scene-film.ts';
import type { WorldId } from './ray-tracer/film/worlds.ts';
import { isPrepared, prepareWorld, traceFully } from './ray-scene-tracer.ts';
import { followHands, noteWork, previewScene, usePreviewWait } from './scene-preview.ts';
import { followDepthJobs } from './app/depth-jobs.ts';
import { notices, reportProblem } from './app/notices.ts';
import {
  BASE_PARTICLES,
  COMPILE_REST_RATIO,
  DRAFT_PARTICLES,
  FORMAT_DESTINATIONS,
  MAX_PARTICLES,
  PARTICLES_PER_QUALITY,
  PHONE_FORMAT,
  PREVIEW_FRAME_GAP_MS,
  QUICK_CHECK_PARTICLES,
  RAY_SAMPLES,
  PRORES_BYTES_PER_PHONE_FRAME,
  REFINE_MS,
  SCENE_PROBLEM,
  SHADER_CHECK_MS,
  SERVER,
  STILL_JPEG_QUALITY,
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
interface FinishedMovie {
  path: string;
  delivery?: string;
  delivery_error?: string;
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
  sceneSamples: number;
  output?: 'h264' | 'prores';
  name?: string;
}
interface RenderPreset extends RenderOptions {
  label: string;
}
interface Runtime {
  engine: Engine | null;
  targets: Targets | null;
  readonly compiled: Compiled | null;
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

export const useCompiled = create<{ latest: Compiled | null }>(() => ({ latest: null }));

export const runtime: Runtime = {
  engine: null,
  targets: null,
  get compiled() {
    return useCompiled.getState().latest;
  },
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
      await linkUsedPrograms();
      await seekVideos(t);
      await traceSceneAt(t, RAY_SAMPLES.final);
      runtime.drawAt(t, opts);
      engine.sync();
      const blob = await (await fetch(canvas.toDataURL('image/jpeg', STILL_JPEG_QUALITY))).blob();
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

async function startRuntime() {
  enterOpenProject();
  const engine = await createEngine(runtime.canvas);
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
  followHands();
  followMedia();
  followDepthJobs(invalidateMedia);
  requestAnimationFrame(loop);
}

let starting: Promise<void> | null = null;
export function showPreviewIn(place: HTMLElement) {
  place.append(runtime.canvas);
  starting ??= startRuntime().catch((e: unknown) => {
    starting = null;
    usePreviewWait.setState({ isWaiting: false });
    useStudio.getState().setError(`The preview cannot start: ${errMsg(e)}`);
  });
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
    const standIns = standInsOf(media);
    if (standIns.size) useStudio.getState().followMedia(standIns);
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
  let restUntil = 0;
  useStudio.subscribe((s, prev) => {
    if (s.opening !== prev.opening) {
      enterOpenProject();
      return;
    }
    if (!s.project || s.project === runtime.lastProject) return;
    markInteraction();
    if (compileQueued) return;
    compileQueued = true;
    const compileNow = () => {
      compileQueued = false;
      const startedAt = performance.now();
      syncProject();
      const doneAt = performance.now();
      restUntil = doneAt + (doneAt - startedAt) * COMPILE_REST_RATIO;
    };
    const wait = restUntil - performance.now();
    if (wait > 0) setTimeout(() => requestAnimationFrame(compileNow), wait);
    else requestAnimationFrame(compileNow);
  });
}

function syncProject(force = false) {
  const p = useStudio.getState().project;
  const targets = runtime.targets;
  if (!p || (!force && p === runtime.lastProject)) return;
  setMedia(mediaNow());
  setTargetAccent(p.meta.accent.rgb);
  setTargetFormat(p.format);
  const recoloured = runtime.lastProject?.meta.accent.hex !== p.meta.accent.hex;
  const reshaped = runtime.lastProject?.format !== p.format;
  runtime.lastProject = p;
  if (runtime.engine && !runtime.rendering) sizePreview(runtime.engine, p.format);
  const compiled = compile(p, force ? null : runtime.compiled);
  useCompiled.setState({ latest: compiled });
  void prepareScenes();
  void linkPrograms();
  runtime.needDraw = true;
  if (!targets) return;
  const ids = subjectsOf(p);
  targets.drop(
    Object.keys(targets.gpuTargets).filter(id => isElementSubject(id) && (recoloured || reshaped || !ids.has(id))),
  );
  void targets.ensureAll(fromPlayhead(p, [...ids]));
}
const clipSubjects = (p: Project) => ['nebula', ...allClips(p).map(c => c.subject)];
function subjectsOf(p: Project) {
  const traced = p.emitters.filter(({ type, enabled }) => type === 'picture' && enabled).map(({ subject }) => subject);
  return new Set([...clipSubjects(p), ...traced]);
}
function fromPlayhead(p: Project, subjects: string[]) {
  const bar = tBar(usePlay.getState().t);
  const clips = allClips(p);
  const barsAway = ({ start, end }: Clip) => Math.max(start - bar, bar - end, 0);
  const nearest = (subject: string) =>
    Math.min(...clips.filter(clip => clip.subject === subject).map(barsAway), Number.MAX_VALUE);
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
  noteWork();
  runtime.interactUntil = performance.now() + REFINE_MS;
  runtime.needDraw = true;
};
let previewedAt = 0;
function loop(now: number) {
  const isDue = now - previewedAt >= PREVIEW_FRAME_GAP_MS;
  if (isDue) {
    previewedAt = now;
    updatePreview();
  }
  requestAnimationFrame(loop);
}
function updatePreview() {
  const play = usePlay.getState();
  if (play.playing) followAudio(play, runtime.audio);
  const interacting = !play.playing && performance.now() < runtime.interactUntil;
  if (!interacting && runtime.draftShown) runtime.needDraw = true;
  if (runtime.canvas.isConnected && (play.playing || runtime.needDraw)) drawPreview(interacting);
  if (runtime.canvas.isConnected && !runtime.rendering) showSceneAt(play);
}
function followAudio(play: PlayState, audio: HTMLAudioElement) {
  const t = audio.currentTime;
  const scene = useStudio.getState().project?.scene;
  play.setT(t);
  const { loop: span, hearing } = useStudio.getState().view;
  const volume = scene ? fadeOutGain(scene.fadeStart, scene.fadeLen, t) : 1;
  audio.volume = hearing === 'clip' ? 0 : volume;
  if (hearing === 'song' || !runtime.compiled) hushClip();
  else hearClip(runtime.compiled, mediaNow(), t, volume);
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
  if (!compiled.clipAt(t).rayScene) engine.showScene(null);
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

const begunWorlds = new Set<WorldId>();
let isPreparing = false;
function nextWorld(): WorldId | undefined {
  const { t } = usePlay.getState();
  const secondsAway = ({ t0, t1 }: CompiledClip) => Math.max(t0 - t, t - t1, 0);
  const waiting = (runtime.compiled?.clips ?? []).filter(
    ({ rayScene }) => rayScene && !begunWorlds.has(rayScene.world),
  );
  return waiting.toSorted((a, b) => secondsAway(a) - secondsAway(b)).at(0)?.rayScene?.world;
}
function isWaitingFor(isReady: (world: WorldId) => boolean): boolean {
  const world = runtime.compiled?.clipAt(usePlay.getState().t).rayScene?.world;
  return world !== undefined && usePreviewWait.getState().isWaiting && isReady(world);
}
async function pictureShown(isReady: (world: WorldId) => boolean = () => true) {
  while (isWaitingFor(isReady)) await new Promise(resolve => setTimeout(resolve, SHADER_CHECK_MS));
}
async function prepareScenes() {
  if (isPreparing) return;
  isPreparing = true;
  for (let world = nextWorld(); world; world = nextWorld()) {
    begunWorlds.add(world);
    await prepareWorld(world).catch((e: unknown) => reportProblem(SCENE_PROBLEM, errMsg(e)));
    await pictureShown(isPrepared);
  }
  isPreparing = false;
}
async function linkUsedPrograms() {
  const { engine, compiled } = runtime;
  if (!engine || !compiled) return;
  await engine.linkUsed(compiled);
  runtime.needDraw = true;
}
async function linkPrograms() {
  try {
    await pictureShown();
    await linkUsedPrograms();
    await runtime.engine?.emitters.link();
  } catch (e) {
    useStudio.getState().setError(`The particles cannot be drawn: ${errMsg(e)}`);
  }
}
async function traceSceneAt(t: number, samples: number) {
  const { engine, compiled } = runtime;
  const film = compiled && sceneFilmAt(compiled, mediaNow(), t);
  if (!engine) return;
  if (!film) {
    engine.showScene(null);
    return;
  }
  const [width, height] = engine.size;
  await traceFully({ film, time: t, width, height }, samples, picture => engine.showScene(picture));
}
function showSceneAt({ playing, t }: PlayState) {
  const { engine, compiled } = runtime;
  if (!engine || !compiled) return;
  const [width, height] = engine.size;
  previewScene({
    compiled,
    media: mediaNow(),
    time: t,
    width,
    height,
    isPlaying: playing,
    isBeingEdited: performance.now() < runtime.interactUntil,
    hasScene: engine.hasScene,
    show: picture => {
      if (runtime.rendering) return;
      if (engine.hasScene !== (picture !== null)) runtime.needDraw = true;
      engine.showScene(picture);
      if (!playing && !runtime.needDraw) finishFrame(engine, compiled, t);
    },
  });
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
    hushClip();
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
async function prepareFrame(t: number, sceneSamples: number) {
  await linkUsedPrograms();
  const missing = missingSubjects(t);
  if (missing.length) await runtime.targets?.ensureAll(missing);
  await seekVideos(t);
  await traceSceneAt(t, sceneSamples);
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
      sceneSamples: RAY_SAMPLES.draft,
    },
    final: {
      label: `For ${dest} · ${full} · 60 fps MP4`,
      fps: 60,
      sub: 1,
      w: f.w,
      h: f.h,
      count: MAX_PARTICLES,
      passes: 4,
      sceneSamples: RAY_SAMPLES.final,
    },
    master: {
      label: `Master for editing · ${full} · ProRes 10-bit + MP4`,
      fps: 60,
      sub: 3,
      w: f.w,
      h: f.h,
      count: MAX_PARTICLES,
      passes: 8,
      sceneSamples: RAY_SAMPLES.master,
      output: 'prores',
    },
  } satisfies Record<string, RenderPreset>;
}
export type RenderPresetName = keyof ReturnType<typeof renderPresets>;
export const masterBytes = (frames: number, w: number, h: number) =>
  frames * PRORES_BYTES_PER_PHONE_FRAME * ((w * h) / (PHONE_FORMAT.w * PHONE_FORMAT.h));

const framePath = (n: number) => `${SERVER.frames}/${String(n).padStart(5, '0')}.jpg`;

export async function measureRender(opts: RenderOptions, t: number): Promise<number | null> {
  const { engine, targets, compiled } = runtime;
  if (runtime.rendering || !engine || !targets || !compiled) return null;
  setPlaying(false);
  const giveBack = borrowEngine(engine, opts.w, opts.h);
  try {
    await linkUsedPrograms();
    await seekVideos(t);
    const frame = async () => {
      await traceSceneAt(t, opts.sceneSamples);
      drawFrame(engine, compiled, targets.gpuTargets, t, {
        sub: opts.sub,
        count: opts.count,
        fps: opts.fps,
        passes: opts.passes,
      });
      engine.sync();
    };
    await frame();
    const a = performance.now();
    await frame();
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
  const { fps, sub, w, h, count, name, sceneSamples, passes = 1, output = 'h264' } = opts;
  const master = output === 'prores';
  const total = Math.round((t1 - t0) * fps);
  const started = performance.now();
  const render: RenderState = { done: 0, total, status: 'running', stop: false };
  runtime.render = render;
  const giveBack = borrowEngine(engine, w, h);
  if (master) engine.setOutput16(true);
  const uploads = startFrameUploads(canvas);
  let address: string | null = null;
  const fade = fadeOutSpan(C0.project.scene.fadeStart, C0.project.scene.fadeLen) ?? undefined;
  try {
    const { id } = await request<{ id: string }>(
      SERVER.renders,
      withJson('POST', { output, w, h, fps, t0, t1, name, fade, song: SONG.id }),
    );
    address = `${SERVER.renders}/${id}`;
    await targets.ensureAll([...subjectsOf(C0.project)]);
    for (let f = 0; f < total; f++) {
      if (render.stop) throw new Error('stopped');
      const t = t0 + f / fps;
      await prepareFrame(t, sceneSamples);
      const compiled = runtime.compiled ?? C0;
      drawFrame(engine, compiled, targets.gpuTargets, t, { sub, count, fps, passes });
      if (engine.gl.isContextLost())
        throw new Error('the GPU reset (WebGL context lost): reload the studio and render again');
      const url = `${address}/frames/${f}`;
      if (master) await send(url, { method: 'PUT', body: new Blob([engine.readFrame16()]) });
      else await uploads.add(f, url);
      render.done = f + 1;
      onProgress?.(progressAfter(f + 1, total, started));
    }
    await uploads.finish();
    onProgress?.({ done: total, total, encoding: true });
    const movie = await request<FinishedMovie>(`${address}/finish`, { method: 'POST' });
    render.file = movie.path;
    render.delivery = movie.delivery;
    if (movie.delivery_error) throw new Error('the master is done, but the MP4 copy failed: ' + movie.delivery_error);
    render.status = 'done';
  } catch (e) {
    render.status = 'error: ' + errMsg(e);
    uploads.stop();
    if (address) await fetch(address, { method: 'DELETE' }).catch(() => {});
  }
  uploads.stop();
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
