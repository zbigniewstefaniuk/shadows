import { RAY_PREVIEW, RAY_SAMPLES_PER_ROUND, RAY_TRACER } from './constants.ts';
import { clamp } from './model/song.ts';
import type { Film } from './ray-tracer/film/types.ts';
import type { WorldId } from './ray-tracer/film/worlds.ts';
import type { Renderer } from './ray-tracer/tracer/renderer.ts';
import { enqueue, type Priority } from './trace-queue.ts';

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

type ShowPicture = (picture: HTMLCanvasElement) => void | Promise<void>;
type IsWorthShowing = boolean;

interface Turn {
  readonly priority: Priority;
  readonly show: ShowPicture;
  readonly trace: (tracer: Tracer, signal: AbortSignal) => Promise<IsWorthShowing>;
}

interface QuietWork {
  readonly view: SceneView;
  readonly samples: number;
  readonly restRatio: () => number;
  readonly keep: ShowPicture;
}

interface Round {
  readonly samples: number;
  readonly spentMs: number;
  readonly budgetMs: number;
  readonly most: number;
}

const NOTHING_REFINED = { view: '', samples: 0 };
const preparedWorlds = new Set<WorldId>();
let opening: Promise<Tracer> | null = null;
let refined = NOTHING_REFINED;
let playingSamples = RAY_PREVIEW.samplesPerRound as number;
let quietSamples = 1;

const affordableSamples = ({ samples, spentMs, budgetMs, most }: Round): number =>
  clamp(Math.round((samples * budgetMs) / spentMs), 1, most);

const rest = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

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

function inTurn({ priority, show, trace }: Turn): Promise<void> {
  const work = async (signal: AbortSignal) => {
    const tracer = await openTracer();
    const worthShowing = await trace(tracer, signal);
    if (tracer.gl.isContextLost())
      throw new Error('the GPU reset (WebGL context lost): reload the studio to see the 3D scene');
    if (worthShowing) await show(tracer.canvas);
  };
  return enqueue({ priority, work });
}

function waitForGpu({ gl }: Tracer) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
}

async function begin(renderer: Renderer, { film, time, width, height }: SceneView) {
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
  inTurn({
    priority: 'render',
    show,
    trace: async tracer => {
      await begin(tracer.renderer, view);
      for (let drawn = 0; drawn < samples; drawn += RAY_SAMPLES_PER_ROUND) {
        tracer.renderer.sample(Math.min(RAY_SAMPLES_PER_ROUND, samples - drawn));
        waitForGpu(tracer);
      }
      tracer.renderer.present();
      waitForGpu(tracer);
      return true;
    },
  });

export const traceQuietly = ({ view, samples, restRatio, keep }: QuietWork): Promise<void> =>
  inTurn({
    priority: 'ahead',
    show: keep,
    trace: async ({ renderer }, signal) => {
      await begin(renderer, view);
      const isPlainPicture = view.film.shot.world === 'clip' && !view.film.melt;
      const needed = isPlainPicture ? RAY_TRACER.filmedSamples : samples;
      for (let drawn = 0; drawn < needed;) {
        if (signal.aborted) return false;
        const round = Math.min(quietSamples, needed - drawn);
        const started = performance.now();
        renderer.sample(round);
        await renderer.settle();
        const spentMs = performance.now() - started;
        drawn += round;
        quietSamples = affordableSamples({
          samples: round,
          spentMs,
          budgetMs: RAY_PREVIEW.quietRoundMs,
          most: RAY_PREVIEW.quietSamplesMax,
        });
        await rest(spentMs * restRatio());
      }
      renderer.present();
      await renderer.settle();
      return true;
    },
  });

export const traceRoughly = (view: SceneView, show: ShowPicture): Promise<void> =>
  inTurn({
    priority: 'shown',
    show,
    trace: async tracer => {
      await begin(tracer.renderer, view);
      const started = performance.now();
      tracer.renderer.sample(playingSamples);
      tracer.renderer.present();
      await tracer.renderer.settle();
      playingSamples = affordableSamples({
        samples: playingSamples,
        spentMs: performance.now() - started,
        budgetMs: RAY_PREVIEW.playingRoundMs,
        most: RAY_PREVIEW.playingSamplesMax,
      });
      return true;
    },
  });

export const forgetRefined = () => {
  refined = NOTHING_REFINED;
};

const nameOf = (view: SceneView) => JSON.stringify(view);

export const isRefined = (view: SceneView): boolean =>
  refined.view === nameOf(view) && refined.samples >= RAY_PREVIEW.stillSamples;

export const refineScene = (view: SceneView, show: ShowPicture): Promise<void> =>
  inTurn({
    priority: 'shown',
    show,
    trace: async tracer => {
      const name = nameOf(view);
      const former = refined.view === name ? refined.samples : 0;
      if (!former) await begin(tracer.renderer, view);
      tracer.renderer.sample(RAY_PREVIEW.samplesPerRound);
      tracer.renderer.present();
      await tracer.renderer.settle();
      refined = { view: name, samples: former + RAY_PREVIEW.samplesPerRound };
      return refined.samples >= RAY_PREVIEW.firstStillSamples;
    },
  });
