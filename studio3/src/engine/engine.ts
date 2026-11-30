import {
  VS_TRI,
  FS_FORM,
  FS_EMIT,
  VS_DRAW,
  VS_STAR,
  FS_STREAK,
  FS_DOWN,
  FS_UP,
  FS_ANA,
  FS_COMP,
  VS_DEPTH,
  FS_DEPTH,
  FS_CLOSE,
} from './glsl.ts';
import { MPH } from '../model/project.ts';
import { clamp } from '../model/song.ts';
import type { Compiled, CompiledEmitter, FrameState } from '../model/derive.ts';
import type { EmitterType, Emitter, LifeEase, Scene } from '../model/types.ts';
import type { CamMats } from './frame.ts';

const orNum = (x: number, d: number) => (Number.isFinite(x) ? x : d);

declare global {
  interface Window {
    /** depth reference distance, tunable from the console */
    DREF?: number;
  }
}

export const TW = 1024,
  TH = 512,
  /** particle capacity */
  NMAX = TW * TH;
/** '#rrggbb' → linear rgb */
export const hexLin = (hex: string): [number, number, number] => {
  const n = parseInt(String(hex).slice(1), 16) || 0,
    lin = (c: number) => Math.pow(c / 255, 2.2);
  return [lin((n >> 16) & 255), lin((n >> 8) & 255), lin(n & 255)];
};
const TYPES: Record<EmitterType, number> = { point: 0, box: 1, sphere: 2, disc: 3, layer: 4, logo: 5 },
  DIRS: Record<Emitter['dir'], number> = { outwards: 0, uniform: 1, directional: 2, disc: 3, motion: 4, trail: 5 };
const Z4 = [0, 0, 0, 0];
/** depth compositing: linear depth range of the front-surface buffer, and how far behind it a particle may sit unhidden */
const ZFAR = 64,
  OCC_EPS = 0.03;
const SIZEL: Record<Emitter['sizeLife'], number> = { constant: 0, grow: 1, shrink: 2, pulse: 3, ramp: 4 },
  OPL: Record<Emitter['opLife'], number> = { fade: 0, inout: 1, constant: 2 },
  COLM: Record<Emitter['colorMode'], number> = { single: 0, gradient: 1, layer: 2, layerRamp: 3 },
  EASE: Record<LifeEase, number> = { linear: 0, smooth: 1, in: 2, out: 3 };

/** a video subject from /js/targets.js; the engine gives it a texture */
export interface TargetVideo {
  el: HTMLVideoElement;
  tex: WebGLTexture | null;
}
/** a particle target from /js/targets.js: positions, colours, optional video and occlusion mask */
export interface TargetData {
  pos: Float32Array;
  col: Uint8Array | Uint8ClampedArray;
  /** brightness match between subjects */
  gain: number;
  video: TargetVideo | null;
  mask?: Uint8Array;
  maskW?: number;
  maskH?: number;
  zs?: number[];
  /** focus point: the subject's median position (photos with a cut-out subject), in target space at depth relief 1 */
  fp?: number[];
}
/** a target uploaded to the GPU */
export interface GpuTarget {
  g: number;
  video: TargetVideo | null;
  p: WebGLTexture;
  c: WebGLTexture;
  mask: WebGLTexture;
  zs: number[];
  fp: number[] | null;
}
interface Program {
  p: WebGLProgram;
  /** cached uniform location */
  u(name: string): WebGLUniformLocation | null;
}
interface RenderTarget {
  t: WebGLTexture;
  f: WebGLFramebuffer;
  w: number;
  h: number;
}
/** particle state written by one evaluation: positions (RGBA32F) + colours (RGBA16F) */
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
  /** turbulence amount / scale */
  nt: number;
  ns: number;
  windAff?: number;
}
type Uniforms = [name: string, value: number][];

export interface Engine {
  gl: WebGL2RenderingContext;
  readonly size: [number, number];
  setSize(w: number, h: number): void;
  upload(T: TargetData): GpuTarget;
  free(g: GpuTarget | undefined): void;
  updateVideo(g: GpuTarget | undefined): void;
  /** per compiled project: motion table + emitter tables */
  prepare(C: Compiled): void;
  clear(): void;
  evalForm(
    slot: number,
    C: Compiled,
    S: FrameState,
    A: GpuTarget,
    B: GpuTarget,
    count: number,
    t: number,
    eyeLocal: number[],
  ): void;
  /** false when the emitter has no GPU buffers yet */
  evalEmitter(e: CompiledEmitter, slot: number, C: Compiled, t: number, src: GpuTarget | null): boolean;
  /** depth compositing: the front surface of the image particles in eval set `slot`, seen by c1
   * (call before beginDraw; with no image particles or "Solid subjects" at 0, compositing is off) */
  frontDepth(slot: number, C: Compiled, c1: CamMats, count: number, t: number, hasForm: boolean): void;
  beginDraw(): void;
  camU(pr: Program, c1: CamMats, c0: CamMats, sc: Scene, aper: number): void;
  drawStars(C: Compiled, c1: CamMats, c0: CamMats, wt: number, aper: number): void;
  drawSet(
    kind: 'form' | 'emitter',
    cur: number,
    prev: number,
    C: Compiled,
    c1: CamMats,
    c0: CamMats,
    count: number,
    wt: number,
    dt: number,
    aper: number,
    e?: CompiledEmitter,
  ): void;
  endDraw(): void;
  /** bloom, anamorphic streaks and the final grade to the canvas */
  finish(C: Compiled, t: number, fade: number, flash: number, core: number[], S: FrameState): void;
  /** blocks until the GPU has finished the frame */
  sync(): void;
  /** supersampling jitter for the next evalForm calls: amount = particle spacing at size byte 64 (0 = off), seed = pass */
  setJitter(amount: number, seed: number): void;
  /** which streak segment of the frame's exposure the next draws are (0 = newest), of n in total */
  setSegment(index: number, n: number): void;
  /** when on, finish() also renders the final image into a 16-bit float target (for readFrame16) */
  setOutput16(on: boolean): void;
  /** the last finished frame as 16-bit RGB: W·H·3 values 0..65535, rows top-down, gamma-encoded like the canvas.
   * The returned array is reused by the next call. Needs setOutput16(true) before finish(). */
  readFrame16(): Uint16Array<ArrayBuffer>;
}

export function createEngine(canvas: HTMLCanvasElement): Engine {
  const gl = canvas.getContext('webgl2', {
    antialias: false,
    preserveDrawingBuffer: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  if (!gl) throw new Error('This browser has no WebGL2.');
  if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('Float render targets are not supported.');
  gl.bindVertexArray(gl.createVertexArray());
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  /* one instanced 4-vertex strip per particle (tried: one indexed triangle list instead, 2026-11-30 — same speed at
     1080p, so the instancing is not the bottleneck; the streak draw is fill + per-vertex work) */
  const drawQuads = (n: number) => gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
  const prog = (vs: string, fs: string, name: string): Program => {
    const sh = (type: GLenum, src: string) => {
      const o = gl.createShader(type);
      if (!o) throw new Error(name + ': could not create a shader');
      gl.shaderSource(o, src);
      gl.compileShader(o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(name + ': ' + gl.getShaderInfoLog(o));
      return o;
    };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(name + ': ' + gl.getProgramInfoLog(p));
    const u = new Map<string, WebGLUniformLocation | null>();
    return {
      p,
      u: n => {
        if (!u.has(n)) u.set(n, gl.getUniformLocation(p, n));
        return u.get(n) ?? null;
      },
    };
  };
  const P = {
    form: prog(VS_TRI, FS_FORM, 'form'),
    emit: prog(VS_TRI, FS_EMIT, 'emitter'),
    draw: prog(VS_DRAW, FS_STREAK, 'draw'),
    star: prog(VS_STAR, FS_STREAK, 'stars'),
    down: prog(VS_TRI, FS_DOWN, 'down'),
    up: prog(VS_TRI, FS_UP, 'up'),
    ana: prog(VS_TRI, FS_ANA, 'anamorphic'),
    comp: prog(VS_TRI, FS_COMP, 'comp'),
    front: prog(VS_DEPTH, FS_DEPTH, 'front depth'),
    close: prog(VS_TRI, FS_CLOSE, 'front depth closing'),
  };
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
    const t = mkTex(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, null, gl.LINEAR),
      f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { t, f, w, h };
  };
  const freeRt = (r: RenderTarget) => {
    gl.deleteTexture(r.t);
    gl.deleteFramebuffer(r.f);
  };
  /** a depth-only target (24-bit, sampled as a texture) for the front surface */
  const depthRt = (w: number, h: number): RenderTarget => {
    const t = mkTex(w, h, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null, gl.NEAREST),
      f = gl.createFramebuffer();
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
    const p = mkTex(TW, rows, gl.RGBA32F, gl.RGBA, gl.FLOAT, null, gl.NEAREST),
      c = mkTex(TW, rows, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, null, gl.NEAREST),
      f = gl.createFramebuffer();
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
  const FS = [evalSet(TH), evalSet(TH)];
  const dummy = mkTex(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 128, 255]), gl.LINEAR);
  const zeroMask = mkTex(1, 1, gl.R8, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0]), gl.LINEAR);
  const zeroF = mkTex(1, 1, gl.RGBA32F, gl.RGBA, gl.FLOAT, new Float32Array(4), gl.NEAREST);
  /* supersampling jitter, and the optional 16-bit copy of the final image (master renders) */
  const jit = [0, 0],
    seg = [0, 1];
  let out16On = false,
    out16: RenderTarget | null = null,
    read32 = new Float32Array(0),
    read16 = new Uint16Array(0);
  let W = 0,
    H = 0,
    /* frame targets: the HDR frame, the bloom chain (each half the size), the anamorphic streak buffer and the
       half-resolution front depth (z, with zTmp for the closing filter) */
    frame: {
      hdr: RenderTarget;
      chain: RenderTarget[];
      ana: RenderTarget;
      z: RenderTarget;
      zTmp: RenderTarget;
    } | null = null,
    /* depth compositing for the current segment: [on, depth range, tolerance (subject), softness, tolerance (plate)] */
    occ: [number, number, number, number, number] = [0, 64, 0.03, 0.05, 0.03],
    motTex: WebGLTexture | null = null,
    motStamp: number | null = null,
    motN = 1;
  const targets = () => {
    if (!frame) throw new Error('setSize() must be called before drawing');
    return frame;
  };
  const EM = new Map<string, EmitterGpu>(); // emitter id → its GPU buffers and table
  const bindProgram = (pr: Program) => {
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
  const physUniforms = (pr: Program, C: Compiled, t: number, o: PhysOptions) => {
    const sc = C.P.scene,
      w = C.windAtVec(t),
      M = C.motionAt(t);
    bindT(pr, 'uMot', motTex || zeroF, 9);
    gl.uniform1i(pr.u('uMotN'), motN);
    gl.uniform1i(pr.u('uOct'), sc.oct | 0);
    gl.uniform1i(pr.u('uWMode'), sc.windMode === 'vortex' ? 1 : 0);
    gl.uniform3f(pr.u('uWind'), w[0], w[1], w[2]);
    gl.uniform3f(pr.u('uWC'), M[0][3], M[1][3], M[2][3]);
    f1(pr, [
      ['uAir', o.air],
      ['uGrav', o.grav],
      ['uNT', o.nt],
      ['uNS', o.ns],
      ['uEvo', sc.evo],
      ['uWindAff', o.windAff ?? 1],
    ]);
  };
  const E: Engine = {
    gl,
    get size(): [number, number] {
      return [W, H];
    },
    setSize(w, h) {
      if (w === W && h === H) return;
      W = w;
      H = h;
      canvas.width = w;
      canvas.height = h;
      if (out16) {
        freeRt(out16);
        out16 = null;
      }
      if (frame) {
        // release the previous size's targets (switching between preview and render sizes)
        freeRt(frame.hdr);
        freeRt(frame.ana);
        freeRt(frame.z);
        freeRt(frame.zTmp);
        frame.chain.forEach(freeRt);
      }
      const chain: RenderTarget[] = [];
      let cw = w,
        ch = h;
      for (let k = 0; k < 6; k++) {
        cw = Math.max(1, cw >> 1);
        ch = Math.max(1, ch >> 1);
        chain.push(rt(cw, ch));
      }
      frame = {
        hdr: rt(w, h),
        chain,
        ana: rt(chain[1].w, chain[1].h),
        z: depthRt(chain[0].w, chain[0].h),
        zTmp: depthRt(chain[0].w, chain[0].h),
      };
    },
    upload(T) {
      const g: GpuTarget = {
        g: T.gain,
        video: T.video,
        p: mkTex(TW, TH, gl.RGBA32F, gl.RGBA, gl.FLOAT, T.pos, gl.NEAREST),
        c: mkTex(TW, TH, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, T.col, gl.NEAREST),
        mask:
          T.mask && T.maskW && T.maskH
            ? mkTex(T.maskW, T.maskH, gl.R8, gl.RED, gl.UNSIGNED_BYTE, T.mask, gl.LINEAR)
            : zeroMask,
        zs: T.zs || [0, 0],
        fp: T.fp || null,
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
    },
    updateVideo(g) {
      if (!g || !g.video || g.video.el.readyState < 2) return;
      gl.bindTexture(gl.TEXTURE_2D, g.video.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, g.video.el);
    },
    prepare(C) {
      if (C.stamp !== motStamp) {
        if (motTex) gl.deleteTexture(motTex);
        motTex = mkTex(C.NT, 4, gl.RGBA32F, gl.RGBA, gl.FLOAT, C.mot, gl.NEAREST);
        motStamp = C.stamp;
        motN = C.NT;
      }
      const keep = new Set<string>();
      for (const e of C.emitters) {
        keep.add(e.id);
        let s = EM.get(e.id);
        const rows = e.pool / TW;
        if (!s || s.rows !== rows) {
          if (s) {
            s.sets.forEach(freeSet);
            gl.deleteTexture(s.table);
          }
          s = { rows, sets: [evalSet(rows), evalSet(rows)], table: null, stamp: null };
          EM.set(e.id, s);
        }
        if (s.stamp !== e.stamp) {
          if (s.table) gl.deleteTexture(s.table);
          s.table = mkTex(C.NT, 2, gl.RGBA32F, gl.RGBA, gl.FLOAT, e.table, gl.NEAREST);
          s.stamp = e.stamp;
        }
      }
      for (const [id, s] of EM)
        if (!keep.has(id)) {
          s.sets.forEach(freeSet);
          gl.deleteTexture(s.table);
          EM.delete(id);
        }
    },
    clear() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, targets().hdr.f);
      gl.viewport(0, 0, W, H);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    },
    evalForm(slot, C, S, A, B, count, t, eyeLocal) {
      const sc = C.P.scene,
        set = FS[slot],
        pr = bindProgram(P.form),
        val = (p: string) => C.val(p, t);
      gl.bindFramebuffer(gl.FRAMEBUFFER, set.f);
      gl.viewport(0, 0, TW, Math.ceil(count / TW));
      gl.disable(gl.BLEND);
      bindT(pr, 'uPA', A.p, 0);
      bindT(pr, 'uCA', A.c, 1);
      bindT(pr, 'uPB', B.p, 2);
      bindT(pr, 'uCB', B.c, 3);
      bindT(pr, 'uVA', A.video?.tex ?? dummy, 4);
      bindT(pr, 'uVB', B.video?.tex ?? dummy, 5);
      bindT(pr, 'uMaskA', A.mask || zeroMask, 6);
      bindT(pr, 'uMaskB', B.mask || zeroMask, 7);
      physUniforms(pr, C, t, { air: sc.airRes, grav: val('gravity'), nt: val('turb'), ns: sc.nscale });
      f1(pr, [
        ['uMix', S.mix],
        ['uStagger', S.stagger],
        ['uBurst', S.burst],
        ['uTurb', S.turb * val('turb')],
        ['uSwirl', S.swirl],
        ['uLift', S.lift],
        ['uCollapse', S.collapse],
        ['uW', S.w],
        ['uT', t],
        ['uGlow', S.glow],
        ['uRing', S.ring],
        ['uRingR', S.ringR],
        ['uGA', A.g],
        ['uGB', B.g],
        ['uBg', S.bg],
        ['uMono', S.mono],
        ['uGain', 1.5],
        ['uBell', S.bell],
        ['uDebris', S.debris / 100],
        ['uDepth', val('depth')],
        ['uThick', val('thick')],
        ['uOpacity', val('opacity') / 100],
        ['uSizeVar', sc.sizeVar / 100],
        ['uGrip', val('grip') / MPH],
        ['uGripVar', sc.gripVar / 100],
        ['uInherit', sc.inherit / 100],
        ['uLife', sc.life],
        ['uLifeVar', sc.lifeVar / 100],
        ['uReform', sc.reform],
        ['uNST', sc.nscale],
        ['uDref', typeof window.DREF === 'number' ? window.DREF : 3.2],
        ['uMaskOcc', sc.solid > 0 ? 0 : 1], // depth compositing replaces the 2.5D mask occlusion
      ]);
      // exact shortcuts (see FS_FORM): one target on both sides; no particle fast enough to tear off in its current or
      // previous life cycle (the shader looks back up to 2 lives + the 1/30 s velocity window)
      const lifeMax = sc.life * (1 + sc.lifeVar / 100),
        gripMin = val('grip') * (1 - sc.gripVar / 100),
        calm = gripMin > 0 && C.airBoundMax(t - 2 * lifeMax - 0.05, t) < gripMin;
      f1(pr, [
        ['uSame', A === B ? 1 : 0],
        ['uCalm', calm ? 1 : 0],
      ]);
      const za = A.zs || [0, 0],
        zb = B.zs || [0, 0];
      gl.uniform2f(pr.u('uZsA'), za[0], za[1]);
      gl.uniform2f(pr.u('uZsB'), zb[0], zb[1]);
      // volume thickness tapers to the subject's outline only where a real mask exists (zeroMask = none)
      gl.uniform2f(pr.u('uHasMask'), A.mask && A.mask !== zeroMask ? 1 : 0, B.mask && B.mask !== zeroMask ? 1 : 0);
      gl.uniform3f(pr.u('uEye'), eyeLocal[0], eyeLocal[1], eyeLocal[2]);
      gl.uniform3f(pr.u('uC'), 0, 0.1, 0.12);
      const sw = S.sw || Z4,
        fl = S.fl || Z4;
      gl.uniform1i(pr.u('uMode'), S.mode | 0);
      f1(pr, [
        ['uLocal', S.local || 0],
        ['uIgn', S.ign || 0],
        ['uFo', S.fo || 0],
        ['uSeed', S.seed || 0],
        ['uLo', S.lo || 0.28],
        ['uHand', S.hand ?? 0.14],
        ['uCrest', S.crest || 0],
        ['uWave', S.wave || 0],
        ['uCurl', S.curl ?? 1],
        ['uFz', S.fz || 0],
      ]);
      const swc = S.swc || Z4;
      gl.uniform2f(pr.u('uSwC'), swc[0], swc[1]);
      gl.uniform2f(pr.u('uJit'), jit[0], jit[1]);
      // ambient forces (always on) and the photo / video edge feather
      const edge = (g: GpuTarget) => (g.video ? 2 : g.mask !== zeroMask ? 1 : 0);
      f1(pr, [
        ['uTurbA', S.aTurb * val('turb')],
        ['uSwirlA', S.aSwirl],
        ['uLiftA', S.aLift],
        ['uGlowA', S.aGlow],
        ['uDustK', S.dustK],
        // motion push (a project saved before these params existed reads NaN: use the defaults)
        ['uPush', Math.max(0, orNum(val('push'), 1))],
        ['uPushSwirl', Math.max(0, orNum(val('pushSwirl'), 0.6))],
        ['uPushFade', clamp(orNum(val('pushFade'), 0.5), 0, 1)],
        ['uFeather', sc.feather ?? 0.24],
      ]);
      gl.uniform2f(pr.u('uEdge'), edge(A), edge(B));
      gl.uniform4f(pr.u('uSw'), sw[0], sw[1], sw[2], sw[3]);
      gl.uniform4f(pr.u('uFl'), fl[0], fl[1], fl[2], fl[3]);
      gl.uniform3f(pr.u('uTint'), S.tint[0], S.tint[1], S.tint[2]);
      gl.uniform3f(pr.u('uAcc'), ...C.variant.accent);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    evalEmitter(e, slot, C, t, src) {
      const s = EM.get(e.id);
      if (!s) return false;
      const set = s.sets[slot],
        pr = bindProgram(P.emit);
      gl.bindFramebuffer(gl.FRAMEBUFFER, set.f);
      gl.viewport(0, 0, TW, s.rows);
      gl.disable(gl.BLEND);
      bindT(pr, 'uEm', s.table, 0);
      bindT(pr, 'uSrcP', src ? src.p : zeroF, 1);
      bindT(pr, 'uSrcC', src ? src.c : dummy, 2);
      physUniforms(pr, C, t, { air: e.airRes, grav: e.gravity, nt: e.turb, ns: e.nscale, windAff: e.windAffect / 100 });
      gl.uniform1i(pr.u('uType'), TYPES[e.type] ?? 0);
      gl.uniform1i(pr.u('uDir'), DIRS[e.dir] ?? 0);
      gl.uniform1i(pr.u('uMode'), e.mode === 'explode' ? 1 : 0);
      gl.uniform1i(pr.u('uColorMode'), COLM[e.colorMode] ?? 1);
      gl.uniform1i(pr.u('uSizeLife'), SIZEL[e.sizeLife] ?? 0);
      gl.uniform1i(pr.u('uOpLife'), OPL[e.opLife] ?? 0);
      gl.uniform1i(pr.u('uSrcN'), src ? NMAX : 1);
      gl.uniform1i(pr.u('uEmN'), C.NT);
      f1(pr, [
        ['uT', t],
        ['uW', C.worldAt(t)],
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
      gl.uniform3f(pr.u('uColA'), ...hexLin(e.color));
      gl.uniform3f(pr.u('uColB'), ...hexLin(e.color2));
      gl.uniform3f(pr.u('uColC'), ...hexLin(e.color3));
      gl.uniform1i(pr.u('uColStops'), e.colStops === '3' ? 3 : 2);
      gl.uniform1i(pr.u('uColEase'), EASE[e.colEase] ?? 0);
      gl.uniform1f(pr.u('uColMid'), e.colMid / 100);
      gl.uniform3f(pr.u('uSzR'), e.sizeA / 100, e.sizeM / 100, e.sizeB / 100);
      gl.uniform1f(pr.u('uSzMid'), e.sizeMid / 100);
      gl.uniform1i(pr.u('uSzEase'), EASE[e.sizeEase] ?? 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return true;
    },
    frontDepth(slot, C, c1, count, t, hasForm) {
      const solid = C.P.scene.solid / 100,
        { z, zTmp } = targets();
      // particles closer than the volume thickness to the front belong to the same surface and never hide each other;
      // background-plate particles are spread through only 0.35x the thickness, so they get a tighter tolerance
      const thick = Math.max(0, C.val('thick', t));
      occ = [hasForm && solid > 0 ? 1 : 0, ZFAR, OCC_EPS + thick, 0.05 / Math.max(solid, 0.05), OCC_EPS + 0.35 * thick];
      if (!occ[0]) return;
      const set = FS[slot];
      gl.bindFramebuffer(gl.FRAMEBUFFER, z.f);
      gl.viewport(0, 0, z.w, z.h);
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.depthFunc(gl.LESS);
      gl.clearDepth(1);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      let pr = bindProgram(P.front);
      bindT(pr, 'uP1', set.p, 0);
      bindT(pr, 'uC1', set.c, 1);
      gl.uniformMatrix4fv(pr.u('uVP1'), false, c1.VP);
      gl.uniform2f(pr.u('uRes'), z.w, z.h);
      f1(pr, [
        ['uPx', (c1.pxs * z.h) / H],
        ['uSize', 1.6 * Math.sqrt(3 / count) * C.P.scene.size],
        ['uFar', ZFAR],
      ]);
      drawQuads(count);
      // closing: fill pinholes between particles (min), then restore the silhouette (max)
      gl.depthFunc(gl.ALWAYS);
      pr = bindProgram(P.close);
      for (const [src, dst, max] of [
        [z, zTmp, 0],
        [zTmp, z, 1],
      ] as const) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, dst.f);
        bindT(pr, 'uSrc', src.t, 0);
        gl.uniform1f(pr.u('uMax'), max);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.depthFunc(gl.LESS);
      gl.disable(gl.DEPTH_TEST);
    },
    beginDraw() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, targets().hdr.f);
      gl.viewport(0, 0, W, H);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
    },
    camU(pr, c1, c0, sc, aper) {
      gl.uniformMatrix4fv(pr.u('uVP1'), false, c1.VP);
      gl.uniformMatrix4fv(pr.u('uVP0'), false, c0.VP);
      gl.uniform2f(pr.u('uRes'), W, H);
      f1(pr, [
        ['uPx', c1.pxs],
        ['uFocus', (c1.fd ?? c1.dist - 0.2) + c1.focus],
        ['uMaxLen', 0.3 * H],
        ['uFog', sc.fog],
        ['uAper', aper],
        ['uBokeh', sc.bokeh ?? 0.7],
        ['uSpark', (sc.spark ?? 70) / 100],
        ['uSegI', seg[0]],
        ['uSegN', seg[1]],
      ]);
      bindT(pr, 'uFront', targets().z.t, 3);
      gl.uniform4f(pr.u('uOccP'), occ[0], occ[1], occ[2], occ[3]);
      gl.uniform1f(pr.u('uOccPlate'), occ[4]);
    },
    drawStars(C, c1, c0, wt, aper) {
      const sc = C.P.scene;
      if (sc.stars <= 0) return;
      const pr = bindProgram(P.star);
      E.camU(pr, c1, c0, sc, aper);
      gl.uniform3fv(pr.u('uR1'), c1.drift);
      gl.uniform3fv(pr.u('uR0'), c0.drift);
      gl.uniform3f(pr.u('uAcc'), ...C.variant.accent);
      gl.uniform3f(pr.u('uWC'), c1.centre[0], c1.centre[1], c1.centre[2]);
      const ln = 1 / (sc.size * sc.size);
      f1(pr, [
        ['uBox', 26],
        ['uI', 0.85 * wt * ln * sc.stars],
        ['uSR', 0.003 * sc.size],
      ]);
      drawQuads(16000);
    },
    drawSet(kind, cur, prev, C, c1, c0, count, wt, dt, aper, e) {
      const isForm = kind === 'form',
        sets = isForm ? FS : e ? EM.get(e.id)?.sets : undefined;
      if (!sets) return;
      const sc = C.P.scene,
        pr = bindProgram(P.draw);
      E.camU(pr, c1, c0, sc, aper);
      bindT(pr, 'uP1', sets[cur].p, 0);
      bindT(pr, 'uP0', sets[prev].p, 1);
      bindT(pr, 'uC1', sets[cur].c, 2);
      const sp = hexLin(sc.spdcol);
      gl.uniform3f(pr.u('uSpdCol'), sp[0], sp[1], sp[2]);
      const ln = isForm ? 1 / (sc.size * sc.size) : 1;
      f1(pr, [
        ['uSize', isForm || !e ? 1.6 * Math.sqrt(3 / count) * sc.size : 0.008 * e.psize],
        ['uInvDt', dt > 1e-6 ? 1 / dt : 0],
        ['uSpdLo', sc.spdlo],
        ['uSpdHi', Math.max(sc.spdhi, sc.spdlo + 0.05)],
        ['uSpdAmt', isForm ? sc.spdamt / 100 : 0],
        ['uWt', wt * ln],
        // image particles carry their own flags; continuous emitters fade behind the subject, bursts always glow
        ['uOccMode', isForm ? 0 : e?.mode === 'explode' ? 2 : 1],
      ]);
      drawQuads(count);
    },
    endDraw() {
      gl.disable(gl.BLEND);
    },
    finish(C, t, fade, flash, core, S) {
      if (out16On && !out16) {
        // created before any texture is bound for the passes below (mkTex binds on the active unit).
        // 32-bit float: half float keeps only ~11 bits near white, too coarse for a 10-bit master
        const t32 = mkTex(W, H, gl.RGBA32F, gl.RGBA, gl.FLOAT, null, gl.NEAREST),
          f32 = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, f32);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t32, 0);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        out16 = { t: t32, f: f32, w: W, h: H };
      }
      const sc = C.P.scene,
        { hdr, chain, ana } = targets();
      let src = hdr,
        pr = bindProgram(P.down);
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
      const anaAmt = C.val('ana', t) ?? 0.5;
      if (anaAmt > 0.001) {
        // before the up-sample adds the haze into chain[1]: streaks come from the hottest light only
        pr = bindProgram(P.ana);
        gl.bindFramebuffer(gl.FRAMEBUFFER, ana.f);
        gl.viewport(0, 0, ana.w, ana.h);
        bindT(pr, 'uT', chain[1].t, 0);
        bindT(pr, 'uL', chain[3].t, 1); // local mean: the streak source is high-passed against it
        gl.uniform1f(pr.u('uStep'), 0.0042);
        gl.uniform1f(pr.u('uThr'), 0.9);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      pr = bindProgram(P.up);
      gl.uniform1f(pr.u('uK'), 0.5 + 0.5 * (sc.bloomSpread ?? 0.5));
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      for (let k = chain.length - 1; k > 0; k--) {
        const s = chain[k],
          d = chain[k - 1];
        gl.bindFramebuffer(gl.FRAMEBUFFER, d.f);
        gl.viewport(0, 0, d.w, d.h);
        bindT(pr, 'uT', s.t, 0);
        gl.uniform2f(pr.u('uTx'), 0.5 / s.w, 0.5 / s.h);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, W, H);
      pr = bindProgram(P.comp);
      bindT(pr, 'uH', hdr.t, 0);
      bindT(pr, 'uB', chain[0].t, 1);
      bindT(pr, 'uA', ana.t, 2);
      const cv = hexLin(sc.cvcol),
        blend = clamp(C.val('cvblend', t) / 100 + 0.85 * S.cv, 0, 1);
      f1(pr, [
        ['uBI', 0.42 * sc.bloom],
        ['uEx', 1.12 * Math.pow(2, C.val('exposure', t)) * (1 - (S.dip || 0))],
        ['uAna', anaAmt > 0.001 ? 2.2 * anaAmt : 0],
        ['uCA', 0.012 * (sc.ca ?? 0.35)],
        ['uGrain', 0.012 * orNum(C.val('grain', t), 1)], // 'grain' (×, default 1): hidden param for codec tests
        ['uT', Math.floor(t * 60) * 0.731],
        ['uFade', fade],
        ['uFlash', flash],
        ['uAsp', W / H],
        ['uCVB', blend],
        ['uVib', sc.vib / 100],
        ['uHot', sc.hot],
        ['uPal', clamp((C.val('palette', t) ?? 85) / 100, 0, 1)],
        ['uSplit', (sc.split ?? 50) / 100],
      ]);
      gl.uniform2f(pr.u('uCore'), core[0], core[1]);
      gl.uniform3f(pr.u('uAcc'), ...C.variant.accent);
      gl.uniform3f(pr.u('uCV'), cv[0], cv[1], cv[2]);
      const lk = S.tint,
        ll = Math.max(0.05, 0.2126 * lk[0] + 0.7152 * lk[1] + 0.0722 * lk[2]);
      gl.uniform3f(pr.u('uLook'), lk[0] / ll, lk[1] / ll, lk[2] / ll);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (out16On) {
        // the same composite once more, into a float target: a 16-bit master frame with no 8-bit rounding
        gl.bindFramebuffer(gl.FRAMEBUFFER, out16!.f);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }
    },
    setSegment(index, n) {
      seg[0] = index;
      seg[1] = Math.max(1, n);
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
      const n = W * H;
      if (read32.length !== n * 4) {
        read32 = new Float32Array(n * 4);
        read16 = new Uint16Array(n * 3);
      }
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, out16.f);
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.FLOAT, read32);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      // RGBA float, bottom-up → RGB 0..65535, top-down
      const f = read32,
        o = read16,
        row = W * 3;
      for (let y = 0; y < H; y++) {
        let si = (H - 1 - y) * W * 4,
          di = y * row;
        for (let x = 0; x < W; x++, si += 4, di += 3) {
          const r = f[si],
            g = f[si + 1],
            b = f[si + 2];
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
  return E;
}
