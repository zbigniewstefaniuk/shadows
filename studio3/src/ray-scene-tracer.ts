import { RAY_PREVIEW, RAY_SAMPLES_PER_ROUND } from './constants.ts';
import { clamp } from './model/song.ts';
import type { Film } from './ray-tracer/film/types.ts';
import type { WorldId } from './ray-tracer/film/worlds.ts';
import type { Renderer } from './ray-tracer/tracer/renderer.ts';

export interface SceneView {
  readonly film: Film;
  readonly time: number;
  readonly width: number;
  readonly height: number;
}

interface Tracer {
  readonly canvas: HTMLCanvasElement;
  readonly gl: WebGL2RenderingContext;
  readonly renderer: Renderer;
}

type ShowPicture = (picture: HTMLCanvasElement) => void;
type IsWorthShowing = boolean;

const NOTHING_REFINED = { view: '', samples: 0 };
const preparedWorlds = new Set<WorldId>();
let opening: Promise<Tracer> | null = null;
let turn: Promise<unknown> = Promise.resolve();
let refined = NOTHING_REFINED;
let playingSamples = RAY_PREVIEW.samplesPerRound as number;

async function createTracer(): Promise<Tracer> {
  const { createRenderer } = await import('./ray-tracer/tracer/renderer.ts');
  const canvas = document.createElement('canvas');
  const renderer = await createRenderer(canvas);
  const gl = canvas.getContext('webgl2');
  if (!gl) throw new Error('This browser has no WebGL 2');
  return { canvas, gl, renderer };
}

function openTracer(): Promise<Tracer> {
  opening ??= createTracer().catch((error: unknown) => {
    opening = null;
    throw error;
  });
  return opening;
}

function inTurn(show: ShowPicture, trace: (tracer: Tracer) => Promise<IsWorthShowing>): Promise<void> {
  const result = turn.then(async () => {
    const tracer = await openTracer();
    const worthShowing = await trace(tracer);
    if (tracer.gl.isContextLost())
      throw new Error('the GPU reset (WebGL context lost): reload the studio to see the 3D scene');
    if (worthShowing) show(tracer.canvas);
  });
  turn = result.catch(() => undefined);
  return result;
}

function waitForGpu({ gl }: Tracer) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
}

async function begin({ renderer }: Tracer, { film, time, width, height }: SceneView) {
  if (refined.samples < RAY_PREVIEW.stillSamples) refined = NOTHING_REFINED;
  renderer.resize(width, height);
  await renderer.begin(film, time);
}

export const isPrepared = (world: WorldId): boolean => preparedWorlds.has(world);

export async function prepareWorlds(worlds: readonly WorldId[]): Promise<void> {
  const { renderer } = await openTracer();
  await Promise.all(worlds.map(world => renderer.prepare(world)));
  for (const world of worlds) preparedWorlds.add(world);
}

export const traceFully = (view: SceneView, samples: number, show: ShowPicture): Promise<void> =>
  inTurn(show, async tracer => {
    await begin(tracer, view);
    for (let drawn = 0; drawn < samples; drawn += RAY_SAMPLES_PER_ROUND) {
      tracer.renderer.sample(Math.min(RAY_SAMPLES_PER_ROUND, samples - drawn));
      waitForGpu(tracer);
    }
    tracer.renderer.present();
    waitForGpu(tracer);
    return true;
  });

export const traceQuietly = (view: SceneView, samples: number, show: ShowPicture): Promise<void> =>
  inTurn(show, async tracer => {
    await begin(tracer, view);
    const isPlainPicture = view.film.shot.world === 'clip' && !view.film.melt;
    const needed = isPlainPicture ? 1 : samples;
    for (let drawn = 0; drawn < needed; drawn += RAY_PREVIEW.storedSamplesPerRound) {
      if (drawn) await tracer.renderer.settle();
      tracer.renderer.sample(RAY_PREVIEW.storedSamplesPerRound);
    }
    tracer.renderer.present();
    if (!isPlainPicture) await tracer.renderer.settle();
    return true;
  });

export const traceRoughly = (view: SceneView, show: ShowPicture): Promise<void> =>
  inTurn(show, async tracer => {
    await begin(tracer, view);
    const started = performance.now();
    tracer.renderer.sample(playingSamples);
    tracer.renderer.present();
    await tracer.renderer.settle();
    const spent = performance.now() - started;
    const affordable = Math.round((playingSamples * RAY_PREVIEW.playingRoundMs) / spent);
    playingSamples = clamp(affordable, 1, RAY_PREVIEW.playingSamplesMax);
    return true;
  });

export const forgetRefined = () => {
  refined = NOTHING_REFINED;
};

const nameOf = (view: SceneView) => JSON.stringify(view);

export const isRefined = (view: SceneView): boolean =>
  refined.view === nameOf(view) && refined.samples >= RAY_PREVIEW.stillSamples;

export const refineScene = (view: SceneView, show: ShowPicture): Promise<void> =>
  inTurn(show, async tracer => {
    const name = nameOf(view);
    const former = refined.view === name ? refined.samples : 0;
    if (!former) await begin(tracer, view);
    tracer.renderer.sample(RAY_PREVIEW.samplesPerRound);
    tracer.renderer.present();
    await tracer.renderer.settle();
    refined = { view: name, samples: former + RAY_PREVIEW.samplesPerRound };
    return refined.samples >= RAY_PREVIEW.firstStillSamples;
  });
