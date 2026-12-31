import {
  BLOOM_LEVELS,
  BLOOM_SPREAD,
  DENOISE_SPACINGS,
  FIGURE,
  FILMED_SAMPLES,
  FRAME_RATE,
  PLASTIC_RATIO_SHARE,
  SOLID_FIGURE,
} from '../constants.ts';
import { clipSecond, progressIn, type Span, valueAt } from '../film/timeline.ts';
import type { ClipCut, ClipSlot, Film, Palette } from '../film/types.ts';
import type { WorldId } from '../film/worlds.ts';
import { createCrowdTexture } from './crowd.ts';
import { flashAt, meltingCamera, paletteUniforms, sampleTime, shotUniforms } from './frame-values.ts';
import { type Figure, openFigure } from './figure.ts';
import {
  bindTextures,
  buildProgram,
  createTarget,
  deleteTarget,
  drawScreen,
  firstTexture,
  openContext,
  type Program,
  setUniforms,
  type Target,
  type TextureUse,
  type Uniforms,
} from './gl.ts';
import { createLettering, type Lettering, typedEdge } from './lettering.ts';
import { createNoiseTexture } from './noise.ts';
import { openPicture, type Picture } from './pictures.ts';
import { FINISH_SHADERS, type FinishStep, VERTEX_SHADER, WORLD_SHADERS } from './shaders.ts';

interface Layer {
  readonly span: Span;
  readonly program: Program;
  readonly pictures: Readonly<Record<ClipSlot, Picture | null>>;
  readonly lettering: Lettering | null;
  readonly figure: Figure | null;
  readonly typedEdge: number;
  readonly colors: Uniforms;
}

interface Scene {
  readonly film: Film;
  readonly time: number;
  readonly shown: Layer;
  readonly coming: Layer | null;
  samples: number;
}

interface Targets {
  readonly sum: Target;
  readonly average: Target;
  readonly guide: Target;
  readonly clean: readonly [Target, Target];
  readonly small: readonly Target[];
  readonly wide: readonly Target[];
}

export interface Renderer {
  resize(width: number, height: number): void;
  prepare(world: WorldId): Promise<void>;
  begin(film: Film, time: number): Promise<void>;
  sample(count: number): number;
  present(): void;
  settle(): Promise<void>;
}

const FENCE_CHECK_MS = 1;
const NO_BODY = [0, 0, 0] as const;
const BODY_SIZE = [SOLID_FIGURE.columns, SOLID_FIGURE.rows, SOLID_FIGURE.slices].map(
  count => count * SOLID_FIGURE.step,
);

interface Remembered<Name, Thing> {
  readonly known: Map<Name, Promise<Thing>>;
  readonly name: Name;
  readonly open: () => Promise<Thing>;
}

function remembered<Name, Thing>({ known, name, open }: Remembered<Name, Thing>): Promise<Thing> {
  const thing = known.get(name) ?? open();
  known.set(name, thing);
  thing.catch(() => known.delete(name));
  return thing;
}

export async function createRenderer(canvas: HTMLCanvasElement): Promise<Renderer> {
  const gl = openContext(canvas);
  const worlds = new Map<WorldId, Promise<Program>>();
  const pictures = new Map<string, Promise<Picture>>();
  const letterings = new Map<string, Lettering>();
  const figures = new Map<string, Promise<Figure>>();
  const noise = createNoiseTexture(gl);
  const steps = Object.keys(FINISH_SHADERS) as readonly FinishStep[];
  const [crowd, ...finishers] = await Promise.all([
    createCrowdTexture(gl),
    ...steps.map(step => buildProgram(gl, VERTEX_SHADER, FINISH_SHADERS[step])),
  ]);
  const finish = Object.fromEntries(steps.map((step, index) => [step, finishers[index]])) as Record<
    FinishStep,
    Program
  >;
  const emptyPicture = gl.createTexture();
  let targets: Targets | null = null;
  let scene: Scene | null = null;

  const worldProgram = (world: WorldId): Promise<Program> => {
    return remembered({
      known: worlds,
      name: world,
      open: () => buildProgram(gl, VERTEX_SHADER, WORLD_SHADERS[world]),
    });
  };

  const showPicture = async (span: Span, slot: ClipSlot, time: number, taken?: ClipCut): Promise<Picture | null> => {
    const cut = span.shot[slot];
    if (!cut) return null;
    const place = taken?.name === cut.name ? `coming ${slot}` : slot;
    const name = `${place} ${cut.name} ${cut.depth ?? ''}`;
    const picture = await remembered({ known: pictures, name, open: () => openPicture(gl, cut) });
    await picture.show(clipSecond(cut, span, time));
    return picture;
  };

  const figureFor = (address: string): Promise<Figure> => {
    return remembered({ known: figures, name: address, open: () => openFigure(gl, address) });
  };

  const letteringFor = (words: string): Lettering => {
    const known = letterings.get(words) ?? createLettering(gl, words);
    letterings.set(words, known);
    return known;
  };

  const openLayer = async (span: Span, time: number, palette: Palette, over?: Span): Promise<Layer> => {
    const { shot } = span;
    const [program, clip, left, right, figure] = await Promise.all([
      worldProgram(shot.world),
      showPicture(span, 'clip', time, over?.shot.clip),
      showPicture(span, 'left', time, over?.shot.left),
      showPicture(span, 'right', time, over?.shot.right),
      shot.person ? figureFor(shot.person) : null,
    ]);
    const lettering = shot.words ? letteringFor(shot.words) : null;
    const progress = progressIn(span, time);
    return {
      span,
      program,
      pictures: { clip, left, right },
      lettering,
      figure,
      typedEdge: lettering ? typedEdge(lettering, valueAt(shot, 'typed', progress)) : 1,
      colors: paletteUniforms(palette, valueAt(shot, 'color', progress)),
    };
  };

  const applyLayer = (
    { program, lettering, figure, pictures: shown, colors, typedEdge: edge }: Layer,
    time: number,
  ) => {
    const { clip, left, right } = shown;
    const { sum } = ready().targets;
    gl.useProgram(program.handle);
    bindTextures(gl, program, [
      { uniform: 'uNoise', texture: noise, kind: gl.TEXTURE_3D },
      { uniform: 'uCrowd', texture: crowd, kind: gl.TEXTURE_2D_ARRAY },
      picture('uClip', clip?.texture ?? emptyPicture),
      picture('uLeft', left?.texture ?? emptyPicture),
      picture('uRight', right?.texture ?? emptyPicture),
      picture('uLetters', lettering?.texture ?? emptyPicture),
      picture('uFigure', figure?.sheets ?? emptyPicture),
      picture('uOutfit', figure?.outfit ?? emptyPicture),
      { uniform: 'uBody', texture: figure?.body ?? noise, kind: gl.TEXTURE_3D },
    ]);
    setUniforms(gl, program, {
      ...colors,
      uResolution: [sum.width, sum.height],
      uSeed: Math.round(time * FRAME_RATE),
      uHasClip: clip ? 1 : 0,
      uHasLeft: left ? 1 : 0,
      uHasRight: right ? 1 : 0,
      uClipAspect: clip?.aspect ?? 1,
      uLayers: clip?.layers ?? 1,
      uLeftAspect: left?.aspect ?? 1,
      uRightAspect: right?.aspect ?? 1,
      uLettersAspect: lettering?.aspect ?? 1,
      uTypedEdge: edge,
      uFigureStep: figure?.sheets ? FIGURE.step : 0,
      uFigureFloor: FIGURE.floorRows,
      uBodyLow: SOLID_FIGURE.low,
      uBodySize: figure?.body ? BODY_SIZE : NO_BODY,
      ...(lettering ? { uLetterEnds: lettering.letterEnds } : {}),
    });
  };

  const isFilmed = ({ film, coming }: Scene): boolean => film.shot.world === 'clip' && !coming;

  const ready = (): { readonly scene: Scene; readonly targets: Targets } => {
    if (!scene || !targets) throw new Error('Begin a frame before drawing it');
    return { scene, targets };
  };

  const run = (step: FinishStep, target: Target | null, textures: readonly TextureUse[], values = {}) => {
    gl.useProgram(finish[step].handle);
    bindTextures(gl, finish[step], textures);
    setUniforms(gl, finish[step], values);
    drawScreen(gl, finish[step], target);
  };

  const picture = (uniform: string, texture: WebGLTexture): TextureUse => ({ uniform, texture, kind: gl.TEXTURE_2D });

  const cleanNoise = (from: Targets, glow: WebGLTexture): Target => {
    const nextOf = (source: Target) => (source === from.clean[0] ? from.clean[1] : from.clean[0]);
    let source = from.average;
    for (const spacing of DENOISE_SPACINGS) {
      const target = nextOf(source);
      const guide = picture('uGuide', firstTexture(from.guide));
      run('denoise', target, [picture('uColor', firstTexture(source)), guide], { uSpacing: spacing });
      source = target;
    }
    const complete = nextOf(source);
    run('addGlow', complete, [picture('uColor', firstTexture(source)), picture('uGlow', glow)]);
    return complete;
  };

  const bloom = (from: Targets, source: Target): Target => {
    let current = source;
    for (const target of from.small) {
      run('shrink', target, [picture('uColor', firstTexture(current))]);
      current = target;
    }
    for (let level = from.wide.length - 1; level >= 0; level--) {
      const sharper = from.small[level];
      const target = from.wide[level];
      if (!sharper || !target) continue;
      const textures = [picture('uColor', firstTexture(sharper)), picture('uSmaller', firstTexture(current))];
      run('grow', target, textures, { uSpread: BLOOM_SPREAD });
      current = target;
    }
    return current;
  };

  const release = (old: Targets) => {
    const all = [old.sum, old.average, old.guide, ...old.clean, ...old.small, ...old.wide];
    for (const target of all) deleteTarget(gl, target);
  };

  return {
    resize(width, height) {
      if (targets?.sum.width === width && targets.sum.height === height) return;
      if (targets) release(targets);
      canvas.width = width;
      canvas.height = height;
      const one = (format: number, shrink = 1) =>
        createTarget(gl, {
          width: Math.max(1, Math.round(width / shrink)),
          height: Math.max(1, Math.round(height / shrink)),
          format,
          count: 1,
        });
      const levels = Array.from({ length: BLOOM_LEVELS }, (_, level) => 2 ** (level + 1));
      const guide = one(gl.RGBA16F);
      const average = one(gl.RGBA16F);
      gl.bindFramebuffer(gl.FRAMEBUFFER, average.frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, firstTexture(guide), 0);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
      targets = {
        sum: createTarget(gl, { width, height, format: gl.RGBA32F, count: 3 }),
        average,
        guide,
        clean: [one(gl.RGBA16F), one(gl.RGBA16F)],
        small: levels.map(shrink => one(gl.RGBA16F, shrink)),
        wide: levels.slice(0, -1).map(shrink => one(gl.RGBA16F, shrink)),
      };
      scene = null;
    },

    async prepare(world) {
      await worldProgram(world);
    },

    async begin(film, time) {
      const { melt, palette } = film;
      const [shown, coming] = await Promise.all([
        openLayer(film, time, palette),
        melt ? openLayer(melt, time, palette, film) : null,
      ]);
      scene = { film, time, shown, coming, samples: 0 };
      if (!targets) throw new Error('Set a size before drawing');
      gl.bindFramebuffer(gl.FRAMEBUFFER, targets.sum.frame);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    },

    sample(count) {
      const { scene: current, targets: into } = ready();
      const { film, time, shown, coming } = current;
      const wanted = isFilmed(current) ? Math.min(count, FILMED_SAMPLES - current.samples) : count;
      const numbers = Array.from({ length: wanted }, (_, index) => current.samples + index);
      const comes = (sample: number) => (sample * PLASTIC_RATIO_SHARE) % 1 >= 1 - (film.melt?.share ?? 0);
      const draw = (layer: Layer, samples: readonly number[]) => {
        if (!samples.length) return;
        applyLayer(layer, time);
        for (const uSample of samples) {
          const moment = sampleTime(time, uSample);
          const camera = layer === coming ? meltingCamera(film, layer.span, moment) : undefined;
          setUniforms(gl, layer.program, {
            ...shotUniforms(layer.span, moment, camera),
            uSample,
            ...(layer.figure ? { uHand: layer.figure.hand } : {}),
          });
          drawScreen(gl, layer.program, into.sum);
        }
      };
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      draw(
        shown,
        numbers.filter(sample => !coming || !comes(sample)),
      );
      if (coming) draw(coming, numbers.filter(comes));
      gl.disable(gl.BLEND);
      current.samples += wanted;
      return current.samples;
    },

    present() {
      const { scene: current, targets: from } = ready();
      const [colorSum, guideSum, glowSum] = from.sum.textures;
      if (!colorSum || !guideSum || !glowSum) return;
      run('average', from.average, [picture('uColor', colorSum), picture('uGuide', guideSum)]);
      const clean = isFilmed(current) ? from.average : cleanNoise(from, glowSum);
      const { film, time, shown } = current;
      const { grade } = film;
      run(
        'grade',
        null,
        [
          picture('uColor', firstTexture(clean)),
          picture('uBloom', firstTexture(bloom(from, clean))),
          picture('uGuide', firstTexture(from.guide)),
        ],
        {
          ...shown.colors,
          uResolution: [from.sum.width, from.sum.height],
          uSeed: Math.round(time * FRAME_RATE),
          uFlash: flashAt(film, time),
          uFlood: valueAt(film.shot, 'flood', progressIn(film, time)),
          uExposure: grade.exposure,
          uContrast: grade.contrast,
          uGlow: grade.glow,
          uGrain: grade.grain,
          uVignette: grade.vignette,
        },
      );
    },

    async settle() {
      const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!fence) return;
      gl.flush();
      while (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) {
        await new Promise(resolve => setTimeout(resolve, FENCE_CHECK_MS));
      }
      gl.deleteSync(fence);
    },
  };
}
