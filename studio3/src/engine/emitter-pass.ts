import { hexToLinear } from '../model/life-curves.ts';
import type { CompiledEmitter } from '../model/compile-emitters.ts';
import type { Compiled } from '../model/derive.ts';
import type { ChildMode, Emitter, EmitterType, FloorKind, PicturePart } from '../model/types.ts';
import { EMITTER_LOOK_SCALE, EMITTER_SIZE_UNIT, EMITTER_TABLE_ROWS, TARGET_WIDTH } from '../constants.ts';
import {
  FS_EMITTER,
  FS_EMITTER_CHILDREN,
  FS_EMITTER_SPRITE,
  FS_EMITTER_TRAIL,
  LOOK_CODE,
  VS_EMITTER_DOT,
  VS_EMITTER_SPRITE,
  VS_EMITTER_TRAIL,
} from './emitter-glsl.ts';
import type { EvalSet, GpuTarget, LinkInTurn, LinkNow, PhysOptions, Program, Uniforms } from './engine.ts';
import type { CamMats } from './frame.ts';
import { FS_STREAK, VS_TRI } from './glsl.ts';

const TYPE_CODE: Record<EmitterType, number> = { point: 0, box: 1, sphere: 2, disc: 3, layer: 4, picture: 5 };
const DIRECTION_CODE: Record<Emitter['dir'], number> = {
  outwards: 0,
  uniform: 1,
  directional: 2,
  disc: 3,
  motion: 4,
  trail: 5,
};
const COLOR_MODE_CODE: Record<Emitter['colorMode'], number> = {
  single: 0,
  gradient: 1,
  layer: 2,
  layerRamp: 3,
  random: 4,
  layerRandom: 5,
};
const PART_CODE: Record<PicturePart, number> = { all: 0, subject: 1, background: 2, outline: 3 };
const FLOOR_CODE: Record<FloorKind, number> = { none: 0, bounce: 1, stick: 2 };
const CHILD_CODE: Record<ChildMode, number> = { none: 0, along: 1, death: 2 };

export interface EmitterSource {
  target: GpuTarget | null;
  whole: boolean;
  dust: 'skipped' | 'kept';
  from: number;
  to: number;
}

interface EmitterView {
  newer: number;
  older: number;
  camera: CamMats;
  earlierCamera: CamMats;
  weight: number;
  shutterSeconds: number;
  aperture: number;
  t: number;
}

interface EmitterBuffers {
  own: EvalSet[];
  children: EvalSet[];
  table: WebGLTexture | null;
  stamp: number | null;
}

interface GpuKit {
  gl: WebGL2RenderingContext;
  fallbackPicture: WebGLTexture;
  fallbackPoints: WebGLTexture;
  prog: LinkNow;
  progInTurn: LinkInTurn;
  bindProgram: (program: Program) => Program;
  bindT: (program: Program, name: string, texture: WebGLTexture | null, unit: number) => void;
  f1: (program: Program, list: Uniforms) => void;
  mkTable: (width: number, rows: number, data: Float32Array) => WebGLTexture;
  evalSet: (rows: number) => EvalSet;
  freeSet: (set: EvalSet) => void;
  physUniforms: (program: Program, compiled: Compiled, options: PhysOptions) => void;
  cameraUniforms: (program: Program, view: EmitterView, compiled: Compiled) => void;
  halfWidthOf: (whole: boolean) => number;
}

export interface EmitterPass {
  link(): Promise<void>;
  prepare(compiled: Compiled): void;
  evaluate(emitter: CompiledEmitter, slot: number, compiled: Compiled, t: number, sources: EmitterSource[]): void;
  draw(emitter: CompiledEmitter, compiled: Compiled, view: EmitterView): void;
}

const seedOf = ({ id, seed }: Emitter) =>
  Array.from({ length: id.length }, (_, index) => id.charCodeAt(index)).reduce(
    (mixed, code) => (Math.imul(mixed, 31) + code) >>> 0,
    seed * 7919,
  );

const aimOf = ({ dirX, dirY }: Emitter): [number, number, number] => {
  const pitch = (dirX * Math.PI) / 180;
  const heading = (dirY * Math.PI) / 180;
  return [Math.cos(pitch) * Math.sin(heading), Math.sin(pitch), Math.cos(pitch) * Math.cos(heading)];
};

const rowsFor = (texels: number) => Math.ceil(texels / TARGET_WIDTH);

const pictureKind = (target: GpuTarget | null) => {
  if (!target) return 0;
  if (target.video) return 2;
  return target.hasMask ? 1 : 0;
};

export function createEmitterPass(kit: GpuKit): EmitterPass {
  const { gl, bindProgram, bindT, f1 } = kit;
  const buffers = new Map<string, EmitterBuffers>();
  const programs = {
    dots: kit.prog(VS_EMITTER_DOT, FS_STREAK, 'emitter dots'),
    sprites: kit.prog(VS_EMITTER_SPRITE, FS_EMITTER_SPRITE, 'emitter sprites'),
    trails: kit.prog(VS_EMITTER_TRAIL, FS_EMITTER_TRAIL, 'emitter trails'),
  };
  let simulation: { own: Program; children: Program } | null = null;
  let linking: Promise<void> | null = null;
  const linkSimulation = async () => {
    const own = await kit.progInTurn(VS_TRI, FS_EMITTER, 'emitter');
    const children = await kit.progInTurn(VS_TRI, FS_EMITTER_CHILDREN, 'emitter children');
    simulation = { own, children };
  };
  const flags = (target: Program, list: Uniforms) => {
    for (const [name, value] of list) gl.uniform1i(target.u(name), value);
  };

  const release = (buffer: EmitterBuffers) => {
    [...buffer.own, ...buffer.children].forEach(kit.freeSet);
    gl.deleteTexture(buffer.table);
  };

  const resized = (sets: EvalSet[], texels: number): EvalSet[] => {
    const rows = rowsFor(texels);
    if ((sets[0]?.rows ?? 0) === rows) return sets;
    sets.forEach(kit.freeSet);
    return rows > 0 ? [kit.evalSet(rows), kit.evalSet(rows)] : [];
  };

  function lifeUniforms(target: Program, emitter: CompiledEmitter, compiled: Compiled, t: number) {
    kit.physUniforms(target, compiled, {
      air: emitter.airRes,
      grav: 0,
      nt: 0,
      ns: emitter.nscale,
      windAff: emitter.windAffect / 100,
    });
    flags(target, [
      ['uTableN', compiled.tableLength],
      ['uShape', TYPE_CODE[emitter.type]],
      ['uDirection', DIRECTION_CODE[emitter.dir]],
      ['uColorMode', COLOR_MODE_CODE[emitter.colorMode]],
      ['uSlots', emitter.slots],
      ['uBurst', emitter.burstGroups > 0 ? emitter.slots / emitter.burstGroups : 1],
      ['uBurstGroups', emitter.burstGroups],
      ['uPart', PART_CODE[emitter.part]],
      ['uFloor', FLOOR_CODE[emitter.floor]],
      ['uField', emitter.hasField ? 1 : 0],
      ['uStrands', emitter.strands],
    ]);
    gl.uniform1ui(target.u('uSeed'), seedOf(emitter));
    f1(target, [
      ['uT', t],
      ['uStart', emitter.bornFrom],
      ['uEnd', emitter.t1],
      ['uBurstAt', emitter.tBurst],
      ['uBurstEvery', emitter.burstSeconds],
      ['uCycle', emitter.cycle],
      ['uRateMax', emitter.rateMax],
      ['uLife', emitter.life],
      ['uLifeVar', emitter.lifeVar / 100],
      ['uVelVar', emitter.velVar / 100],
      ['uInherit', emitter.inherit / 100],
      ['uHollow', emitter.hollow / 100],
      ['uStep', emitter.step],
      ['uFloorY', emitter.floorY],
      ['uBounce', emitter.bounce / 100],
      ['uFeather', compiled.project.scene.feather],
      ['uSizeVar', emitter.psizeVar / 100],
      ['uFlicker', emitter.flicker / 100],
      ['uColorVar', emitter.colorVar / 100],
      ['uStrandWidth', emitter.strandWidth],
      ['uStray', emitter.stray / 100],
      ['uTiltVar', emitter.tiltVar],
    ]);
    gl.uniform3f(target.u('uAim'), ...aimOf(emitter));
    gl.uniform3f(target.u('uColor'), ...hexToLinear(emitter.color));
    gl.uniform3f(target.u('uFirstColor'), ...emitter.curves.firstStopColor);
    gl.uniform3fv(target.u('uCurves'), emitter.curves.curves);
    gl.uniform3fv(target.u('uOtherStops'), emitter.curves.otherStops);
  }

  function runInto(set: EvalSet, target: Program, sources: EmitterSource[]) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, set.f);
    gl.viewport(0, 0, TARGET_WIDTH, set.rows);
    gl.disable(gl.BLEND);
    gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
    gl.clearBufferfv(gl.COLOR, 1, [0, 0, 0, 0]);
    for (const source of sources) {
      bindT(target, 'uPictureP', source.target?.p ?? kit.fallbackPoints, 1);
      bindT(target, 'uPictureC', source.target?.c ?? kit.fallbackPicture, 2);
      bindT(target, 'uPictureV', source.target?.video?.tex ?? kit.fallbackPicture, 3);
      bindT(target, 'uPictureMask', source.target?.mask ?? kit.fallbackPicture, 4);
      flags(target, [
        ['uPictureKind', pictureKind(source.target)],
        ['uSkipDust', source.dust === 'skipped' ? 1 : 0],
      ]);
      f1(target, [
        ['uPictureHalf', kit.halfWidthOf(source.whole)],
        ['uBornFrom', source.from],
        ['uBornTo', source.to],
      ]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }

  function drawUniforms(target: Program, emitter: CompiledEmitter, compiled: Compiled, view: EmitterView) {
    kit.cameraUniforms(target, view, compiled);
    const scene = compiled.project.scene;
    f1(target, [
      ['uSize', EMITTER_SIZE_UNIT],
      ['uInvDt', view.shutterSeconds > 1e-6 ? 1 / view.shutterSeconds : 0],
      ['uWt', view.weight],
      ['uOccluded', emitter.inFront ? 0 : 1],
      ['uSpdLo', scene.spdlo],
      ['uSpdHi', Math.max(scene.spdhi, scene.spdlo + 0.05)],
      ['uT', view.t],
      ['uTumble', (emitter.tumble * Math.PI) / 180],
      ['uScale', EMITTER_LOOK_SCALE[emitter.look]],
    ]);
    flags(target, [
      ['uLook', LOOK_CODE[emitter.look]],
      ['uSolid', emitter.blend === 'solid' ? 1 : 0],
    ]);
  }

  const bindPair = (target: Program, sets: EvalSet[], { newer, older }: EmitterView) => {
    bindT(target, 'uP1', sets[newer].p, 0);
    bindT(target, 'uP0', sets[older].p, 1);
    bindT(target, 'uC1', sets[newer].c, 2);
  };

  function drawSet(
    emitter: CompiledEmitter,
    compiled: Compiled,
    view: EmitterView,
    sets: EvalSet[],
    count: number,
    stride: number,
  ) {
    const isPlainDot = emitter.look === 'soft' && emitter.blend === 'light';
    const target = bindProgram(isPlainDot ? programs.dots : programs.sprites);
    drawUniforms(target, emitter, compiled, view);
    bindPair(target, sets, view);
    flags(target, [['uStride', stride]]);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
  }

  function drawTrails(emitter: CompiledEmitter, compiled: Compiled, view: EmitterView, sets: EvalSet[]) {
    const target = bindProgram(programs.trails);
    drawUniforms(target, emitter, compiled, view);
    bindPair(target, sets, view);
    flags(target, [['uSamples', emitter.samples]]);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, emitter.slots * (emitter.samples - 1));
  }

  return {
    link: () => (linking ??= linkSimulation()),
    prepare({ emitters, tableLength }) {
      const wanted = new Set(emitters.map(({ id }) => id));
      for (const [id, buffer] of buffers)
        if (!wanted.has(id)) {
          release(buffer);
          buffers.delete(id);
        }
      for (const emitter of emitters) {
        const buffer = buffers.get(emitter.id) ?? { own: [], children: [], table: null, stamp: null };
        buffers.set(emitter.id, buffer);
        if (buffer.stamp === emitter.stamp) continue;
        buffer.own = resized(buffer.own, emitter.slots * emitter.samples);
        buffer.children = resized(buffer.children, emitter.slots * emitter.children);
        gl.deleteTexture(buffer.table);
        buffer.table = kit.mkTable(tableLength, EMITTER_TABLE_ROWS, emitter.table);
        buffer.stamp = emitter.stamp;
      }
    },
    evaluate(emitter, slot, compiled, t, sources) {
      const buffer = buffers.get(emitter.id);
      if (!buffer || !simulation) return;
      const own = bindProgram(simulation.own);
      bindT(own, 'uTable', buffer.table, 0);
      lifeUniforms(own, emitter, compiled, t);
      flags(own, [['uSamples', emitter.samples]]);
      f1(own, [
        ['uTrail', emitter.trail],
        ['uTaper', emitter.taper / 100],
      ]);
      runInto(buffer.own[slot], own, sources);
      if (!emitter.children) return;
      const children = bindProgram(simulation.children);
      bindT(children, 'uTable', buffer.table, 0);
      lifeUniforms(children, emitter, compiled, t);
      flags(children, [
        ['uChildren', emitter.children],
        ['uChildMode', CHILD_CODE[emitter.childMode]],
        ['uChildOwnColour', emitter.childColor === 'own' ? 1 : 0],
      ]);
      f1(children, [
        ['uMaxLife', emitter.maxLife],
        ['uChildLife', emitter.childLife],
        ['uChildSpeed', emitter.childSpeed],
        ['uChildInherit', emitter.childInherit / 100],
        ['uChildSize', emitter.childSize / 100],
      ]);
      gl.uniform3fv(children.u('uChildStops'), emitter.childColors);
      runInto(buffer.children[slot], children, sources);
    },
    draw(emitter, compiled, view) {
      const buffer = buffers.get(emitter.id);
      if (!buffer || !simulation) return;
      if (emitter.samples > 1) drawTrails(emitter, compiled, view, buffer.own);
      drawSet(emitter, compiled, view, buffer.own, emitter.slots, emitter.samples);
      if (emitter.children) drawSet(emitter, compiled, view, buffer.children, emitter.slots * emitter.children, 1);
    },
  };
}
