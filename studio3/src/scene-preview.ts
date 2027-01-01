import { create } from 'zustand';
import { reportProblem } from './app/notices.ts';
import { RAY_PREVIEW, SCENE_PROBLEM, SIGNS_OF_WORK } from './constants.ts';
import type { Compiled } from './model/derive.ts';
import type { MediaItem } from './model/types.ts';
import { sceneFilmAt } from './ray-scene-film.ts';
import {
  dropOldFrames,
  nextFrameToStore,
  pictureOf,
  planFilm,
  storedPictureAt,
  storeFrame,
} from './ray-scene-frames.ts';
import {
  forgetRefined,
  isPrepared,
  isRefined,
  refineScene,
  type SceneView,
  traceQuietly,
  traceRoughly,
} from './ray-scene-tracer.ts';
import type { Film } from './ray-tracer/film/types.ts';
import { clearAhead, isBusyWith } from './trace-queue.ts';
import { errMsg, even } from './util.ts';

export type ScenePicture = HTMLCanvasElement | ImageBitmap | null;

interface Moment {
  readonly compiled: Compiled;
  readonly media: readonly MediaItem[];
  readonly time: number;
  readonly width: number;
  readonly height: number;
  readonly isPlaying: boolean;
  readonly isBeingEdited: boolean;
  readonly hasScene: boolean;
  readonly show: (picture: ScenePicture) => void;
}

interface BrokenClips {
  readonly compiled: Compiled | null;
  readonly ids: Set<string>;
}

export const usePreviewWait = create<{ readonly isWaiting: boolean }>(() => ({ isWaiting: true }));

let workedAt = 0;
let broken: BrokenClips = { compiled: null, ids: new Set() };

export const noteWork = () => {
  workedAt = performance.now();
  clearAhead();
};

export function followHands() {
  const watching = { capture: true, passive: true };
  for (const sign of SIGNS_OF_WORK) window.addEventListener(sign, noteWork, watching);
  window.addEventListener('pointermove', ({ buttons }) => buttons && noteWork(), watching);
}

const idleMs = () => performance.now() - workedAt;
const mayDrawAhead = () => !document.hidden && idleMs() > RAY_PREVIEW.storeAfterMs;
const restRatio = () => {
  const isUserAway = document.hasFocus() && idleMs() > RAY_PREVIEW.userAwayAfterMs;
  return isUserAway ? 0 : RAY_PREVIEW.storeRestRatio;
};

function brokenIn(compiled: Compiled): Set<string> {
  if (broken.compiled !== compiled) broken = { compiled, ids: new Set() };
  return broken.ids;
}

async function draw({ compiled, clip, tracing }: { compiled: Compiled; clip: string; tracing: Promise<void> }) {
  try {
    await tracing;
  } catch (e) {
    brokenIn(compiled).add(clip);
    reportProblem(SCENE_PROBLEM, errMsg(e));
  }
}

function noteWaiting(isWaiting: boolean) {
  if (usePreviewWait.getState().isWaiting !== isWaiting) usePreviewWait.setState({ isWaiting });
}

const isFilmPrepared = ({ shot, melt }: Film): boolean =>
  isPrepared(shot.world) && (!melt || isPrepared(melt.shot.world));

const roughView = (view: SceneView): SceneView => {
  const scale = view.film.shot.world === 'clip' ? 1 : RAY_PREVIEW.playingScale;
  return { ...view, width: even(view.width * scale), height: even(view.height * scale) };
};

function drawAhead({ compiled, media, time }: Moment) {
  const frame = nextFrameToStore({ compiled, media, time, skipped: brokenIn(compiled), isReady: isFilmPrepared });
  if (!frame) {
    void dropOldFrames();
    return;
  }
  if (!isFilmPrepared(frame.film)) return;
  const tracing = traceQuietly({
    view: frame,
    samples: RAY_PREVIEW.storedSamples,
    restRatio,
    keep: canvas => storeFrame(frame, pictureOf(canvas)),
  });
  void draw({ compiled, clip: frame.clip, tracing });
}

export function previewScene(moment: Moment) {
  const { compiled, media, time, width, height, isPlaying, isBeingEdited, hasScene, show } = moment;
  const roughly = isPlaying || isBeingEdited;
  if (!isBeingEdited) planFilm(compiled, media);
  const { id: clip, rayScene } = compiled.clipAt(time);
  const isBroken = brokenIn(compiled).has(clip);
  const isWaiting = rayScene !== undefined && !isBroken && !(hasScene && isPrepared(rayScene.world));
  const stored = roughly || isWaiting ? storedPictureAt(compiled, media, time) : null;
  noteWaiting(isWaiting && !stored);
  if (stored) {
    forgetRefined();
    show(stored);
    return;
  }
  if (isBroken && hasScene) show(null);
  if (isBusyWith('shown')) return;
  const film = isBroken ? null : sceneFilmAt(compiled, media, time);
  if (film && !isFilmPrepared(film)) return;
  const view = film && { film, time, width, height };
  const needsRefining = view && !(hasScene && isRefined(view));
  if (view && roughly) void draw({ compiled, clip, tracing: traceRoughly(roughView(view), show) });
  else if (needsRefining) void draw({ compiled, clip, tracing: refineScene(view, show) });
  else if (!roughly && !isBusyWith('ahead') && mayDrawAhead()) drawAhead(moment);
}
