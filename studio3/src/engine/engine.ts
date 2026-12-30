import {
  VS_TRI,
  FS_FORM,
  FS_FORM_EFFECTS,
  FS_EMIT,
  VS_DRAW,
  FS_STREAK,
  FS_DOWN,
  FS_UP,
  FS_COMP,
  VS_DEPTH,
  FS_DEPTH,
  FS_CLOSE,
} from './glsl.ts';
import { TRANSITION_FX } from '../model/transitions.ts';
import { clamp } from '../model/song.ts';
import type { Compiled, CompiledEmitter, FrameState } from '../model/derive.ts';
import type { EmitterType, Emitter, Scene } from '../model/types.ts';
import { hexToLinear } from '../model/life-curves.ts';
import type { CamMats } from './frame.ts';
import {
  COVERAGE_EVENING,
  DEPTH_REFERENCE_DISTANCE,
  MAX_PARTICLES,
  MPH,
  OCCLUSION_EPSILON,
  PLANE_HALF_WIDTH,
  TARGET_HEIGHT,
  TARGET_WIDTH,
  Z_FAR,
  ZERO_VEC4,
  BREATHE_AMPLITUDE,
  TWINKLE_GAIN,
  FRONT_SURFACE_ERODE_PAIRS,
  SPRAY_MOTION_LOOSEST,
  SPRAY_MOTION_STRICTEST,
  SPRAY_DEFAULT_AMOUNT,
  SPRAY_DEFAULT_LENGTH,
  SPRAY_DEFAULT_SENSITIVITY,
  SPRAY_DEFAULT_LIFE,
  SPRAY_SHORTEST_LIFE,
  VIBRANCE_HOT_HIGHLIGHTS,
  DEFAULT_PALETTE,
  MAX_SHAFTS,
  TRANSITION_WHITE,
} from '../constants.ts';

const orNum = (x: number, d: number) => (Number.isFinite(x) ? x : d);

const sprayThreshold = (sensitivityPct: number) => {
  const strictness = 1 - clamp(sensitivityPct, 0, 100) / 100;
  return SPRAY_MOTION_LOOSEST + (SPRAY_MOTION_STRICTEST - SPRAY_MOTION_LOOSEST) * strictness * strictness;
};

export interface ScreenShaft {
  from: [number, number];
  to: [number, number];
  widthFrom: number;
  widthTo: number;
  power: number;
  billow: number;
}
const transitionColour = (accent: readonly number[], amount: number): [number, number, number] => [
  TRANSITION_WHITE[0] + (accent[0] * 1.25 - TRANSITION_WHITE[0]) * amount,
  TRANSITION_WHITE[1] + (accent[1] * 1.25 - TRANSITION_WHITE[1]) * amount,
  TRANSITION_WHITE[2] + (accent[2] * 1.25 - TRANSITION_WHITE[2]) * amount,
];
const TYPES: Record<EmitterType, number> = { point: 0, box: 1, sphere: 2, disc: 3, layer: 4, logo: 5 };
const DIRS: Record<Emitter['dir'], number> = { outwards: 0, uniform: 1, directional: 2, disc: 3, motion: 4, trail: 5 };
const OPACITY_LIFE_CODE: Record<Emitter['opLife'], number> = { fade: 0, inout: 1, constant: 2 };
const COLOR_MODE_CODE: Record<Emitter['colorMode'], number> = { single: 0, gradient: 1, layer: 2, layerRamp: 3 };

export interface TargetVideo {
  el: HTMLVideoElement;
  tex: WebGLTexture | null;
}
export interface TargetData {
  pos: Float32Array;
  col: Uint8Array | Uint8ClampedArray;
  gain: number;
  video: TargetVideo | null;
  mask?: Uint8Array;
  maskW?: number;
  maskH?: number;
  zs?: number[];
  fp?: number[];
  thicknessShare?: number;
}
export interface GpuTarget {
  g: number;
  video: TargetVideo | null;
  p: WebGLTexture;
  c: WebGLTexture;
  mask: WebGLTexture;
  zs: number[];
  fp: number[] | null;
  thicknessShare: number;
}
interface Program {
  p: WebGLProgram;
  check(): void;
  u(name: string): WebGLUniformLocation | null;
}
interface RenderTarget {
  t: WebGLTexture;
  f: WebGLFramebuffer;
  w: number;
  h: number;
}
interface EvalSet {
  p: WebGLTexture;
  c: WebGLTexture;
  f: WebGLFramebuffer;
  rows: number;
}
interface EmitterGpu {
  rows: number;
  sets: EvalSet[];
  table: WebGLTexture | null;
  stamp: number | null;
}
interface PhysOptions {
  air: number;
  grav: number;
  nt: number;
  ns: number;
  windAff?: number;
}
type Uniforms = [name: string, value: number][];

export interface Engine {
  gl: WebGL2RenderingContext;
  readonly size: [number, number];
  setSize(w: number, h: number): void;
  upload(targetData: TargetData): GpuTarget;
  free(g: GpuTarget | undefined): void;
  updateVideo(g: GpuTarget | undefined): void;
  prepare(compiled: Compiled): void;
  clear(): void;
  evalForm(
    slot: number,
    compiled: Compiled,
    frameState: FrameState,
    targetA: GpuTarget,
    targetB: GpuTarget,
    count: number,
    t: number,
    eyeLocal: number[],
  ): void;
  evalEmitter(
    e: CompiledEmitter,
    slot: number,
    compiled: Compiled,
    t: number,
    src: GpuTarget | null,
    wholePicture: boolean,
  ): boolean;
  frontDepth(
    cur: number,
    prev: number,
    compiled: Compiled,
    cm: CamMats,
    count: number,
    thickness: number,
    hasForm: boolean,
  ): void;
  beginDraw(): void;
  camU(pr: Program, c1: CamMats, c0: CamMats, sc: Scene, aper: number): void;
  drawSet(
    kind: 'form' | 'emitter',
    cur: number,
    prev: number,
    compiled: Compiled,
    c1: CamMats,
    c0: CamMats,
    count: number,
    wt: number,
    dt: number,
    aper: number,
    e?: CompiledEmitter,
  ): void;
  endDraw(): void;
  finish(
    compiled: Compiled,
    t: number,
    fade: number,
    flash: number,
    core: number[],
    frameState: FrameState,
    shafts: ScreenShaft[],
  ): void;
  sync(): void;
  setJitter(amount: number, seed: number): void;
  setSegment(index: number, n: number): void;
  setSlice(from: number, to: number): void;
  setOutput16(on: boolean): void;
  readFrame16(): Uint16Array<ArrayBuffer>;
}

export function createEngine(canvas: HTMLCanvasElement): Engine {
  const gl = canvas.getContext('webgl2', {
    antialias: false,
    preserveDrawingBuffer: false,
    alpha: false,
    powerPreference: 'high-performance',
  });
  if (!gl) throw new Error('This browser has no WebGL2.');
  if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('Float render targets are not supported.');
  gl.bindVertexArray(gl.createVertexArray());
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  const drawQuads = (n: number) => gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
  const prog = (vs: string, fs: string, name: string): Program => {
    const sh = (type: GLenum, src: string) => {
      const o = gl.createShader(type);
      if (!o) throw new Error(name + ': could not create a shader');
      gl.shaderSource(o, src);
      gl.compileShader(o);
      return o;
    };
    const p = gl.createProgram();
    const vertexShader = sh(gl.VERTEX_SHADER, vs);
    const fragmentShader = sh(gl.FRAGMENT_SHADER, fs);
    gl.attachShader(p, vertexShader);
    gl.attachShader(p, fragmentShader);
    gl.linkProgram(p);
    let checked = false;
    const u = new Map<string, WebGLUniformLocation | null>();
    return {
      p,
      check() {
        if (checked) return;
        checked = true;
        if (gl.getProgramParameter(p, gl.LINK_STATUS)) return;
        const reasons = [vertexShader, fragmentShader].map(shader => gl.getShaderInfoLog(shader));
        throw new Error([name, gl.getProgramInfoLog(p), ...reasons].filter(Boolean).join(': '));
      },
      u: n => {
        if (!u.has(n)) u.set(n, gl.getUniformLocation(p, n));
        return u.get(n) ?? null;
      },
    };
  };
  const programs = {
    form: prog(VS_TRI, FS_FORM, 'form'),
    emit: prog(VS_TRI, FS_EMIT, 'emitter'),
    draw: prog(VS_DRAW, FS_STREAK, 'draw'),
    down: prog(VS_TRI, FS_DOWN, 'down'),
    up: prog(VS_TRI, FS_UP, 'up'),
    comp: prog(VS_TRI, FS_COMP, 'comp'),
    front: prog(VS_DEPTH, FS_DEPTH, 'front depth'),
    close: prog(VS_TRI, FS_CLOSE, 'front depth closing'),
  };
  let formEffects: Program | null = null;
  const formEffectsProgram = () => (formEffects ??= prog(VS_TRI, FS_FORM_EFFECTS, 'form with effects'));
  for (const program of Object.values(programs)) program.check();
  const mkTex = (
    w: number,
    h: number,
    ifmt: GLenum,
    fmt: GLenum,
    type: GLenum,
    data: ArrayBufferView | null,
    filt: GLenum,
  ) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, fmt, type, data);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, filt],
      [gl.TEXTURE_MAG_FILTER, filt],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  };
  const rt = (w: number, h: number): RenderTarget => {
    const t = mkTex(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, null, gl.LINEAR);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { t, f, w, h };
  };
  const freeRt = (r: RenderTarget) => {
    gl.deleteTexture(r.t);
    gl.deleteFramebuffer(r.f);
  };
  const depthRt = (w: number, h: number): RenderTarget => {
    const t = mkTex(w, h, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null, gl.NEAREST);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw new Error('depth buffers are not supported on this GPU');
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { t, f, w, h };
  };
  const evalSet = (rows: number): EvalSet => {
    const p = mkTex(TARGET_WIDTH, rows, gl.RGBA32F, gl.RGBA, gl.FLOAT, null, gl.NEAREST);
    const c = mkTex(TARGET_WIDTH, rows, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, null, gl.NEAREST);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, p, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, c, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw new Error('particle buffers are not supported on this GPU');
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { p, c, f, rows };
  };
  const freeSet = (s: EvalSet) => {
    gl.deleteTexture(s.p);
    gl.deleteTexture(s.c);
    gl.deleteFramebuffer(s.f);
  };
  const evalSets = [evalSet(TARGET_HEIGHT), evalSet(TARGET_HEIGHT)];
  const dummy = mkTex(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 128, 255]), gl.LINEAR);
  const zeroMask = mkTex(1, 1, gl.R8, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0]), gl.LINEAR);
  const zeroF = mkTex(1, 1, gl.RGBA32F, gl.RGBA, gl.FLOAT, new Float32Array(4), gl.NEAREST);
  const jit = [0, 0];
  const seg = [0, 1];
  const slice = [0, 0];
  let formCount = MAX_PARTICLES;
  let out16On = false;
  let out16: RenderTarget | null = null;
  let read32 = new Float32Array(0);
  let read16 = new Uint16Array(0);
  let width = 0;
  let height = 0;
  let frame: {
    hdr: RenderTarget;
    chain: RenderTarget[];
    z: RenderTarget;
    zTmp: RenderTarget;
  } | null = null;
  let occ: [number, number, number, number, number] = [0, 64, 0.03, 0.05, 0.03];
  let motTex: WebGLTexture | null = null;
  let motStamp: number | null = null;
  let motN = 1;
  const targets = () => {
    if (!frame) throw new Error('setSize() must be called before drawing');
    return frame;
  };
  const emitterBuffers = new Map<string, EmitterGpu>();
  const bindProgram = (pr: Program) => {
    pr.check();
    gl.useProgram(pr.p);
    return pr;
  };
  const bindT = (pr: Program, n: string, t: WebGLTexture | null, u: number) => {
    gl.activeTexture(gl.TEXTURE0 + u);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.uniform1i(pr.u(n), u);
  };
  const f1 = (pr: Program, list: Uniforms) => {
    for (const [k, v] of list) gl.uniform1f(pr.u(k), v);
  };
  const physUniforms = (pr: Program, compiled: Compiled, o: PhysOptions) => {
    const sc = compiled.project.scene;
    bindT(pr, 'uMot', motTex || zeroF, 9);
    gl.uniform1i(pr.u('uMotN'), motN);
    gl.uniform1i(pr.u('uOct'), sc.oct | 0);
    gl.uniform1i(pr.u('uWMode'), sc.windMode === 'vortex' ? 1 : 0);
    f1(pr, [
      ['uAir', o.air],
      ['uGrav', o.grav],
      ['uNT', o.nt],
      ['uNS', o.ns],
      ['uEvo', sc.evo],
      ['uWindAff', o.windAff ?? 1],
    ]);
  };
  const coverageLevel = (levels: number) => {
    const cellPixels = COVERAGE_EVENING.cellShare * height * Math.sqrt(MAX_PARTICLES / formCount);
    return clamp(Math.round(Math.log2(cellPixels)) - 1, 0, levels - 1);
  };
  const widestHalf = (wholePicture: boolean) =>
    wholePicture ? Math.max(PLANE_HALF_WIDTH, width / height) : PLANE_HALF_WIDTH;
  const engine: Engine = {
    gl,
    get size(): [number, number] {
      return [width, height];
    },
    setSize(w, h) {
      if (w === width && h === height) return;
      width = w;
      height = h;
      canvas.width = w;
      canvas.height = h;
      if (out16) {
        freeRt(out16);
        out16 = null;
      }
      if (frame) {
        freeRt(frame.hdr);
        freeRt(frame.z);
        freeRt(frame.zTmp);
        frame.chain.forEach(freeRt);
      }
      const chain: RenderTarget[] = [];
      let cw = w;
      let ch = h;
      for (let k = 0; k < 6; k++) {
        cw = Math.max(1, cw >> 1);
        ch = Math.max(1, ch >> 1);
        chain.push(rt(cw, ch));
      }
      frame = {
        hdr: rt(w, h),
        chain,
        z: depthRt(w, h),
        zTmp: depthRt(w, h),
      };
    },
    upload(targetData) {
      const g: GpuTarget = {
        g: targetData.gain,
        video: targetData.video,
        p: mkTex(TARGET_WIDTH, TARGET_HEIGHT, gl.RGBA32F, gl.RGBA, gl.FLOAT, targetData.pos, gl.NEAREST),
        c: mkTex(TARGET_WIDTH, TARGET_HEIGHT, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, targetData.col, gl.NEAREST),
        mask:
          targetData.mask && targetData.maskW && targetData.maskH
            ? mkTex(targetData.maskW, targetData.maskH, gl.R8, gl.RED, gl.UNSIGNED_BYTE, targetData.mask, gl.LINEAR)
            : zeroMask,
        zs: targetData.zs || [0, 0],
        fp: targetData.fp || null,
        thicknessShare: targetData.thicknessShare ?? 1,
      };
      if (g.video && !g.video.tex)
        g.video.tex = mkTex(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]), gl.LINEAR);
      return g;
    },
    free(g) {
      if (!g) return;
      gl.deleteTexture(g.p);
      gl.deleteTexture(g.c);
      if (g.mask && g.mask !== zeroMask) gl.deleteTexture(g.mask);
      if (g.video?.tex) {
        gl.deleteTexture(g.video.tex);
        g.video.tex = null;
      }
    },
    updateVideo(g) {
      if (!g || !g.video || g.video.el.readyState < 2) return;
      gl.bindTexture(gl.TEXTURE_2D, g.video.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, g.video.el);
    },
    prepare(compiled) {
      if (compiled.project.clips.some(clip => clip.trans.kind in TRANSITION_FX && clip.trans.kind !== 'none'))
        formEffectsProgram();
      if (compiled.motStamp !== motStamp) {
        if (motTex) gl.deleteTexture(motTex);
        motTex = mkTex(compiled.tableLength, 4, gl.RGBA32F, gl.RGBA, gl.FLOAT, compiled.mot, gl.NEAREST);
        motStamp = compiled.motStamp;
        motN = compiled.tableLength;
      }
      const keep = new Set<string>();
      for (const e of compiled.emitters) {
        keep.add(e.id);
        let s = emitterBuffers.get(e.id);
        const rows = e.pool / TARGET_WIDTH;
        if (!s || s.rows !== rows) {
          if (s) {
            s.sets.forEach(freeSet);
            gl.deleteTexture(s.table);
          }
          s = { rows, sets: [evalSet(rows), evalSet(rows)], table: null, stamp: null };
          emitterBuffers.set(e.id, s);
        }
        if (s.stamp !== e.stamp) {
          if (s.table) gl.deleteTexture(s.table);
          s.table = mkTex(compiled.tableLength, 2, gl.RGBA32F, gl.RGBA, gl.FLOAT, e.table, gl.NEAREST);
          s.stamp = e.stamp;
        }
      }
      for (const [id, s] of emitterBuffers)
        if (!keep.has(id)) {
          s.sets.forEach(freeSet);
          gl.deleteTexture(s.table);
          emitterBuffers.delete(id);
        }
    },
    clear() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, targets().hdr.f);
      gl.viewport(0, 0, width, height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    },
    evalForm(slot, compiled, frameState, targetA, targetB, count, t, eyeLocal) {
      const sc = compiled.project.scene;
      const set = evalSets[slot];
      formCount = count;
      const pr = bindProgram(frameState.fx === TRANSITION_FX.none ? programs.form : formEffectsProgram());
      const val = (p: string) => compiled.val(p, t);
      gl.bindFramebuffer(gl.FRAMEBUFFER, set.f);
      gl.viewport(0, 0, TARGET_WIDTH, Math.ceil(count / TARGET_WIDTH));
      gl.disable(gl.BLEND);
      bindT(pr, 'uPA', targetA.p, 0);
      bindT(pr, 'uCA', targetA.c, 1);
      bindT(pr, 'uPB', targetB.p, 2);
      bindT(pr, 'uCB', targetB.c, 3);
      bindT(pr, 'uVA', targetA.video?.tex ?? dummy, 4);
      bindT(pr, 'uVB', targetB.video?.tex ?? dummy, 5);
      bindT(pr, 'uMaskA', targetA.mask || zeroMask, 6);
      bindT(pr, 'uMaskB', targetB.mask || zeroMask, 7);
      physUniforms(pr, compiled, { air: sc.airRes, grav: val('gravity'), nt: val('turb'), ns: sc.nscale });
      f1(pr, [
        ['uMix', frameState.mix],
        ['uStagger', frameState.stagger],
        ['uBurst', frameState.burst],
        ['uTurb', frameState.turb * val('turb')],
        ['uSwirl', frameState.swirl],
        ['uLift', frameState.lift],
        ['uCollapse', frameState.collapse],
        ['uW', frameState.w],
        ['uT', t],
        ['uGlow', frameState.glow],
        ['uRing', frameState.ring],
        ['uRingR', frameState.ringR],
        ['uGA', targetA.g],
        ['uGB', targetB.g],
        ['uBg', frameState.bg],
        ['uMono', frameState.mono],
        ['uGain', 1.5],
        ['uBell', frameState.bell],
        ['uDebris', frameState.debris / 100],
        ['uDepth', val('depth')],
        ['uOpacity', val('opacity') / 100],
        ['uSizeVar', sc.sizeVar / 100],
        ['uGrip', val('grip') / MPH],
        ['uGripVar', sc.gripVar / 100],
        ['uTearMax', clamp(orNum(val('tearMax'), 100) / 100, 0, 1)],
        ['uInherit', sc.inherit / 100],
        ['uLife', sc.life],
        ['uLifeVar', sc.lifeVar / 100],
        ['uReform', sc.reform],
        ['uNST', sc.nscale],
        ['uDref', DEPTH_REFERENCE_DISTANCE],
        ['uMaskOcc', sc.solid > 0 ? 0 : 1],
      ]);
      const lifeMax = sc.life * (1 + sc.lifeVar / 100);
      const gripMin = val('grip') * (1 - sc.gripVar / 100);
      const calm = gripMin > 0 && compiled.airBoundMax(t - 2 * lifeMax - 0.05, t) < gripMin;
      f1(pr, [
        ['uSame', targetA === targetB && frameState.wholeA === frameState.wholeB ? 1 : 0],
        ['uCalm', calm ? 1 : 0],
      ]);
      const fallOff = compiled.fallOff;
      gl.uniform3fv(pr.u('uFallCurves'), fallOff.curves);
      gl.uniform3fv(pr.u('uFallOtherStops'), fallOff.otherStops);
      gl.uniform3f(pr.u('uFallFirstColor'), ...fallOff.firstStopColor);
      gl.uniform1i(pr.u('uFallColor'), fallOff.colorCode);
      gl.uniform1f(pr.u('uFallColorShare'), fallOff.colorShare);
      const za = targetA.zs || [0, 0];
      const zb = targetB.zs || [0, 0];
      gl.uniform2f(pr.u('uZsA'), za[0], za[1]);
      gl.uniform2f(pr.u('uZsB'), zb[0], zb[1]);
      gl.uniform2f(
        pr.u('uHasMask'),
        targetA.mask && targetA.mask !== zeroMask ? 1 : 0,
        targetB.mask && targetB.mask !== zeroMask ? 1 : 0,
      );
      const thick = val('thick');
      gl.uniform2f(pr.u('uThick'), thick * targetA.thicknessShare, thick * targetB.thicknessShare);
      gl.uniform3f(pr.u('uEye'), eyeLocal[0], eyeLocal[1], eyeLocal[2]);
      gl.uniform3f(pr.u('uC'), 0, 0.1, 0.12);
      const sw = frameState.sw || ZERO_VEC4;
      const fl = frameState.fl || ZERO_VEC4;
      gl.uniform1i(pr.u('uMode'), frameState.mode | 0);
      f1(pr, [
        ['uLocal', frameState.local || 0],
        ['uIgn', frameState.ign || 0],
        ['uFo', frameState.fo || 0],
        ['uSeed', frameState.seed || 0],
        ['uLo', frameState.lo || 0.28],
        ['uHand', frameState.hand ?? 0.14],
        ['uCrest', frameState.crest || 0],
        ['uDepthOrder', frameState.depthOrder || 0],
        ['uWave', frameState.wave || 0],
        ['uCurl', frameState.curl ?? 1],
        ['uFz', frameState.fz || 0],
      ]);
      const swc = frameState.swc || ZERO_VEC4;
      gl.uniform2f(pr.u('uSwC'), swc[0], swc[1]);
      const edge = (g: GpuTarget) => (g.video ? 2 : g.mask !== zeroMask ? 1 : 0);
      f1(pr, [
        ['uTurbA', frameState.aTurb * val('turb')],
        ['uSwirlA', frameState.aSwirl],
        ['uLiftA', frameState.aLift],
        ['uGlowA', frameState.aGlow],
        ['uDustK', frameState.dustK],
        ['uPush', Math.max(0, orNum(val('push'), 1))],
        ['uPushSwirl', Math.max(0, orNum(val('pushSwirl'), 0.6))],
        ['uPushFade', clamp(orNum(val('pushFade'), 0.5), 0, 1)],
        ['uSpray', clamp(orNum(val('spray'), SPRAY_DEFAULT_AMOUNT), 0, 100) / 100],
        ['uSprayLength', Math.max(0, orNum(val('sprayLength'), SPRAY_DEFAULT_LENGTH))],
        ['uSprayFrom', sprayThreshold(orNum(val('spraySens'), SPRAY_DEFAULT_SENSITIVITY))],
        ['uSprayLife', Math.max(SPRAY_SHORTEST_LIFE, orNum(sc.sprayLife, SPRAY_DEFAULT_LIFE))],
        ['uBreathe', (Math.max(0, orNum(val('breathe'), 50)) / 100) * BREATHE_AMPLITUDE],
        ['uTwinkle', (clamp(orNum(val('twinkle'), 25), 0, 100) / 100) * TWINKLE_GAIN],
        ['uFeather', sc.feather ?? 0.24],
        ['uSubjectHold', clamp(orNum(val('subjectHold'), 0), 0, 100) / 100],
        ['uBgDissolve', clamp(orNum(val('bgDissolve'), 0), 0, 100) / 100],
        ['uBgDrift', Math.max(0, orNum(val('bgDrift'), 0))],
        ['uGlint', Math.max(0, orNum(val('glint'), 0))],
        ['uGlintSharp', Math.max(1, sc.glintSharp)],
      ]);
      const lightAzimuth = (orNum(val('glintAz'), 0) * Math.PI) / 180;
      const lightElevation = (orNum(val('glintEl'), 0) * Math.PI) / 180;
      gl.uniform3f(
        pr.u('uGlintLight'),
        Math.sin(lightAzimuth) * Math.cos(lightElevation),
        Math.sin(lightElevation),
        Math.cos(lightAzimuth) * Math.cos(lightElevation),
      );
      gl.uniform3f(pr.u('uGlintColor'), ...hexToLinear(sc.glintColor));
      gl.uniform2f(pr.u('uEdge'), edge(targetA), edge(targetB));
      gl.uniform2f(pr.u('uWidest'), widestHalf(frameState.wholeA), widestHalf(frameState.wholeB));
      gl.uniform4f(pr.u('uSw'), sw[0], sw[1], sw[2], sw[3]);
      gl.uniform4f(pr.u('uFl'), fl[0], fl[1], fl[2], fl[3]);
      gl.uniform3f(pr.u('uTint'), frameState.tint[0], frameState.tint[1], frameState.tint[2]);
      gl.uniform3f(pr.u('uAcc'), ...compiled.accent);
      gl.uniform1i(pr.u('uFx'), frameState.fx);
      gl.uniform4fv(pr.u('uFxP'), frameState.fxP);
      gl.uniform4fv(pr.u('uFlow'), frameState.flow);
      gl.uniform3f(pr.u('uFxCol'), ...transitionColour(compiled.accent, frameState.fxAccent));
      gl.uniform1f(pr.u('uFxAccent'), frameState.fxAccent);
      gl.uniform2f(pr.u('uOwnColour'), frameState.ownColour[0], frameState.ownColour[1]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    evalEmitter(e, slot, compiled, t, src, wholePicture) {
      const s = emitterBuffers.get(e.id);
      if (!s) return false;
      const set = s.sets[slot];
      const pr = bindProgram(programs.emit);
      gl.bindFramebuffer(gl.FRAMEBUFFER, set.f);
      gl.viewport(0, 0, TARGET_WIDTH, s.rows);
      gl.disable(gl.BLEND);
      bindT(pr, 'uEm', s.table, 0);
      bindT(pr, 'uSrcP', src ? src.p : zeroF, 1);
      bindT(pr, 'uSrcC', src ? src.c : dummy, 2);
      bindT(pr, 'uSrcV', src?.video?.tex ?? dummy, 3);
      physUniforms(pr, compiled, {
        air: e.airRes,
        grav: e.gravity,
        nt: e.turb,
        ns: e.nscale,
        windAff: e.windAffect / 100,
      });
      gl.uniform1i(pr.u('uType'), TYPES[e.type] ?? 0);
      gl.uniform1i(pr.u('uDir'), DIRS[e.dir] ?? 0);
      gl.uniform1i(pr.u('uMode'), e.mode === 'explode' ? 1 : 0);
      gl.uniform1i(pr.u('uColorMode'), COLOR_MODE_CODE[e.colorMode] ?? 1);
      gl.uniform1i(pr.u('uOpLife'), OPACITY_LIFE_CODE[e.opLife] ?? 0);
      gl.uniform1i(pr.u('uSrcN'), src ? MAX_PARTICLES : 1);
      gl.uniform1f(pr.u('uSrcWidest'), widestHalf(wholePicture));
      gl.uniform1i(pr.u('uEmN'), compiled.tableLength);
      f1(pr, [
        ['uT', t],
        ['uW', compiled.worldAt(t)],
        ['uT0', e.t0],
        ['uT1', e.t1],
        ['uTB', e.tBurst],
        ['uRateMax', e.rateMax],
        ['uLife', e.life],
        ['uLifeVar', e.lifeVar / 100],
        ['uSizeVar', e.psizeVar / 100],
        ['uSpread', e.spread / 100],
        ['uDirX', e.dirX],
        ['uDirY', e.dirY],
        ['uVelVar', e.velVar / 100],
        ['uInheritE', e.inherit / 100],
        ['uGain', 0.5],
        ['uSeed', (parseInt(e.id.slice(-4), 36) % 997) * 3.17],
      ]);
      gl.uniform3f(pr.u('uSizeXYZ'), e.sizeX, e.sizeY, e.sizeZ);
      gl.uniform3f(pr.u('uColA'), ...hexToLinear(e.color));
      gl.uniform3f(pr.u('uFirstStopColor'), ...e.colors.firstStopColor);
      gl.uniform1fv(pr.u('uSizeCurve'), e.sizeTable);
      gl.uniform1fv(pr.u('uFirstStopWeight'), e.colors.firstStopWeight);
      gl.uniform3fv(pr.u('uOtherStops'), e.colors.otherStops);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return true;
    },
    frontDepth(cur, prev, compiled, cm, count, thickness, hasForm) {
      const solid = compiled.project.scene.solid / 100;
      const { z, zTmp } = targets();
      occ = [
        hasForm && solid > 0 ? 1 : 0,
        Z_FAR,
        OCCLUSION_EPSILON + thickness,
        0.05 / Math.max(solid, 0.05),
        OCCLUSION_EPSILON + 0.35 * thickness,
      ];
      if (!occ[0]) return;
      const set = evalSets[cur];
      gl.bindFramebuffer(gl.FRAMEBUFFER, z.f);
      gl.viewport(0, 0, z.w, z.h);
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.depthFunc(gl.LESS);
      gl.clearDepth(1);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      const pr = bindProgram(programs.front);
      bindT(pr, 'uP1', set.p, 0);
      bindT(pr, 'uC1', set.c, 1);
      bindT(pr, 'uP0', evalSets[prev].p, 2);
      gl.uniformMatrix4fv(pr.u('uVP1'), false, cm.viewProjection);
      gl.uniform2f(pr.u('uRes'), z.w, z.h);
      f1(pr, [
        ['uPx', (cm.pxs * z.h) / height],
        ['uSize', 1.6 * Math.sqrt(3 / count) * compiled.project.scene.size],
        ['uFar', Z_FAR],
      ]);
      drawQuads(count);
      gl.depthFunc(gl.ALWAYS);
      const closeProgram = bindProgram(programs.close);
      const closePass = (src: RenderTarget, dst: RenderTarget, max: number) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, dst.f);
        bindT(closeProgram, 'uSrc', src.t, 0);
        gl.uniform1f(closeProgram.u('uMax'), max);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };
      closePass(z, zTmp, 0);
      closePass(zTmp, z, 1);
      for (let pair = 0; pair < FRONT_SURFACE_ERODE_PAIRS; pair++) {
        closePass(z, zTmp, 1);
        closePass(zTmp, z, 1);
      }
      gl.depthFunc(gl.LESS);
      gl.disable(gl.DEPTH_TEST);
    },
    beginDraw() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, targets().hdr.f);
      gl.viewport(0, 0, width, height);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
    },
    camU(pr, c1, c0, sc, aper) {
      gl.uniformMatrix4fv(pr.u('uVP1'), false, c1.viewProjection);
      gl.uniformMatrix4fv(pr.u('uVP0'), false, c0.viewProjection);
      gl.uniform2f(pr.u('uRes'), width, height);
      f1(pr, [
        ['uPx', c1.pxs],
        ['uFocus', (c1.fd ?? c1.dist - 0.2) + c1.focus],
        ['uMaxLen', 0.3 * height],
        ['uFog', sc.fog],
        ['uAper', aper],
        ['uSpark', (sc.spark ?? 70) / 100],
        ['uSegI', seg[0]],
        ['uSegN', seg[1]],
      ]);
      bindT(pr, 'uFront', targets().z.t, 3);
      gl.uniform4f(pr.u('uOccP'), occ[0], occ[1], occ[2], occ[3]);
      gl.uniform1f(pr.u('uOccPlate'), occ[4]);
    },
    drawSet(kind, cur, prev, compiled, c1, c0, count, wt, dt, aper, e) {
      const isForm = kind === 'form';
      const sets = isForm ? evalSets : e ? emitterBuffers.get(e.id)?.sets : undefined;
      if (!sets) return;
      const sc = compiled.project.scene;
      const pr = bindProgram(programs.draw);
      engine.camU(pr, c1, c0, sc, aper);
      bindT(pr, 'uP1', sets[cur].p, 0);
      bindT(pr, 'uP0', sets[prev].p, 1);
      bindT(pr, 'uC1', sets[cur].c, 2);
      const [rowX, rowY, rowZ] = c1.motion;
      gl.uniform2f(pr.u('uSlice'), slice[0], slice[1]);
      gl.uniform2f(pr.u('uJit'), isForm ? jit[0] : 0, jit[1]);
      gl.uniform3f(pr.u('uJitX'), rowX[0], rowY[0], rowZ[0]);
      gl.uniform3f(pr.u('uJitY'), rowX[1], rowY[1], rowZ[1]);
      const sp = hexToLinear(sc.spdcol);
      gl.uniform3f(pr.u('uSpdCol'), sp[0], sp[1], sp[2]);
      const ln = isForm ? 1 / (sc.size * sc.size) : 1;
      f1(pr, [
        ['uSize', isForm || !e ? 1.6 * Math.sqrt(3 / count) * sc.size : 0.008 * e.psize],
        ['uInvDt', dt > 1e-6 ? 1 / dt : 0],
        ['uSpdLo', sc.spdlo],
        ['uSpdHi', Math.max(sc.spdhi, sc.spdlo + 0.05)],
        ['uSpdAmt', isForm ? sc.spdamt / 100 : 0],
        ['uWt', wt * ln],
        ['uCovers', isForm ? 1 : 0],
        ['uOccMode', isForm ? 0 : e?.mode === 'explode' ? 2 : 1],
      ]);
      drawQuads(count);
    },
    endDraw() {
      gl.disable(gl.BLEND);
    },
    finish(compiled, t, fade, flash, core, frameState, shafts) {
      if (out16On && !out16) {
        const t32 = mkTex(width, height, gl.RGBA32F, gl.RGBA, gl.FLOAT, null, gl.NEAREST);
        const f32 = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, f32);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t32, 0);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        out16 = { t: t32, f: f32, w: width, h: height };
      }
      const sc = compiled.project.scene;
      const { hdr, chain } = targets();
      let src = hdr;
      let pr = bindProgram(programs.down);
      chain.forEach((d, k) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, d.f);
        gl.viewport(0, 0, d.w, d.h);
        bindT(pr, 'uT', src.t, 0);
        gl.uniform2f(pr.u('uTx'), 0.5 / src.w, 0.5 / src.h);
        gl.uniform1f(pr.u('uThr'), k === 0 ? 0.95 : 0);
        gl.uniform1f(pr.u('uKaris'), k === 0 ? 1 : 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        src = d;
      });
      pr = bindProgram(programs.up);
      gl.uniform1f(pr.u('uK'), 0.5 + 0.5 * (sc.bloomSpread ?? 0.5));
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      for (let k = chain.length - 1; k > 0; k--) {
        const s = chain[k];
        const d = chain[k - 1];
        gl.bindFramebuffer(gl.FRAMEBUFFER, d.f);
        gl.viewport(0, 0, d.w, d.h);
        bindT(pr, 'uT', s.t, 0);
        gl.uniform2f(pr.u('uTx'), 0.5 / s.w, 0.5 / s.h);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, width, height);
      pr = bindProgram(programs.comp);
      bindT(pr, 'uH', hdr.t, 0);
      bindT(pr, 'uB', chain[0].t, 1);
      bindT(pr, 'uCoverage', chain[coverageLevel(chain.length)].t, 2);
      const cv = hexToLinear(sc.cvcol);
      const blend = clamp(compiled.val('cvblend', t) / 100 + 0.85 * frameState.cv, 0, 1);
      f1(pr, [
        ['uBI', 0.42 * sc.bloom],
        ['uEx', 1.12 * Math.pow(2, compiled.val('exposure', t)) * (1 - (frameState.dip || 0))],
        ['uCA', 0.012 * (sc.ca ?? 0.35)],
        ['uGrain', 0.012 * orNum(compiled.val('grain', t), 1)],
        ['uT', Math.floor(t * 60) * 0.731],
        ['uFade', fade],
        ['uFlash', flash],
        ['uAsp', width / height],
        ['uCVB', blend],
        ['uVib', sc.vib / 100],
        ['uHot', VIBRANCE_HOT_HIGHLIGHTS],
        ['uPal', clamp((compiled.val('palette', t) ?? DEFAULT_PALETTE) / 100, 0, 1)],
        ['uSplit', (sc.split ?? 50) / 100],
      ]);
      gl.uniform2f(pr.u('uCore'), core[0], core[1]);
      gl.uniform3f(pr.u('uAcc'), ...compiled.accent);
      gl.uniform3f(pr.u('uCV'), cv[0], cv[1], cv[2]);
      const shaftEnds = new Float32Array(MAX_SHAFTS * 4);
      const shaftShapes = new Float32Array(MAX_SHAFTS * 4);
      const shown = shafts.slice(0, MAX_SHAFTS);
      shown.forEach((shaft, k) => {
        shaftEnds.set([...shaft.from, ...shaft.to], k * 4);
        shaftShapes.set([shaft.widthFrom, shaft.widthTo, shaft.power, shaft.billow], k * 4);
      });
      gl.uniform1i(pr.u('uShaftN'), shown.length);
      gl.uniform4fv(pr.u('uShaftAB'), shaftEnds);
      gl.uniform4fv(pr.u('uShaftW'), shaftShapes);
      gl.uniform3f(pr.u('uShaftCol'), ...transitionColour(compiled.accent, frameState.fxAccent));
      gl.uniform4f(pr.u('uLeak'), frameState.leak[0], frameState.leak[1], frameState.leak[2], frameState.leak[3]);
      f1(pr, [
        ['uRays', frameState.rays],
        ['uVeil', frameState.veil],
        ['uClock', t],
      ]);
      const lk = frameState.tint;
      const ll = Math.max(0.05, 0.2126 * lk[0] + 0.7152 * lk[1] + 0.0722 * lk[2]);
      gl.uniform3f(pr.u('uLook'), lk[0] / ll, lk[1] / ll, lk[2] / ll);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (out16On) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, out16!.f);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }
    },
    setSegment(index, n) {
      seg[0] = index;
      seg[1] = Math.max(1, n);
    },
    setSlice(from, to) {
      slice[0] = from;
      slice[1] = to;
    },
    setJitter(amount, seed) {
      jit[0] = amount;
      jit[1] = seed;
    },
    setOutput16(on) {
      out16On = on;
      if (!on && out16) {
        freeRt(out16);
        out16 = null;
      }
    },
    readFrame16() {
      if (!out16) throw new Error('readFrame16() needs setOutput16(true) before the frame is finished');
      const n = width * height;
      if (read32.length !== n * 4) {
        read32 = new Float32Array(n * 4);
        read16 = new Uint16Array(n * 3);
      }
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, out16.f);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.FLOAT, read32);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      const f = read32;
      const o = read16;
      const row = width * 3;
      for (let y = 0; y < height; y++) {
        let si = (height - 1 - y) * width * 4;
        let di = y * row;
        for (let x = 0; x < width; x++, si += 4, di += 3) {
          const r = f[si];
          const g = f[si + 1];
          const b = f[si + 2];
          o[di] = r <= 0 ? 0 : r >= 1 ? 65535 : (r * 65535 + 0.5) | 0;
          o[di + 1] = g <= 0 ? 0 : g >= 1 ? 65535 : (g * 65535 + 0.5) | 0;
          o[di + 2] = b <= 0 ? 0 : b >= 1 ? 65535 : (b * 65535 + 0.5) | 0;
        }
      }
      return o;
    },
    sync() {
      const b = new Uint8Array(4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b);
    },
  };
  return engine;
}
