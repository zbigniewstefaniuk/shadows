import { NMAX, type Engine, type GpuTarget } from './engine.ts';
import { DUR, smooth, fadeOutGain } from '../model/song.ts';
import type { Compiled, CompiledEmitter, FrameState } from '../model/derive.ts';

type Vec3 = [number, number, number];
/** column-major 4×4 */
type Mat4 = Float32Array;

export function persp(f: number, a: number, n: number, fa: number): Mat4 {
  const t = 1 / Math.tan(f / 2),
    nf = 1 / (n - fa);
  return new Float32Array([t / a, 0, 0, 0, 0, t, 0, 0, 0, 0, (fa + n) * nf, -1, 0, 0, 2 * fa * n * nf, 0]);
}
export function lookAt(e: Vec3, c: Vec3, u: Vec3): Mat4 {
  let zx = e[0] - c[0],
    zy = e[1] - c[1],
    zz = e[2] - c[2],
    l = Math.hypot(zx, zy, zz);
  zx /= l;
  zy /= l;
  zz /= l;
  let xx = u[1] * zz - u[2] * zy,
    xy = u[2] * zx - u[0] * zz,
    xz = u[0] * zy - u[1] * zx;
  l = Math.hypot(xx, xy, xz);
  xx /= l;
  xy /= l;
  xz /= l;
  const yx = zy * xz - zz * xy,
    yy = zz * xx - zx * xz,
    yz = zx * xy - zy * xx;
  return new Float32Array([
    xx,
    yx,
    zx,
    0,
    xy,
    yy,
    zy,
    0,
    xz,
    yz,
    zz,
    0,
    -(xx * e[0] + xy * e[1] + xz * e[2]),
    -(yx * e[0] + yy * e[1] + yz * e[2]),
    -(zx * e[0] + zy * e[1] + zz * e[2]),
    1,
  ]);
}
export function mul4(a: Mat4, b: Mat4): Mat4 {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
  return o;
}
/** the camera and the subject transform at one instant */
export interface CamMats {
  VP: Mat4;
  /** pixels per unit at distance 1 */
  pxs: number;
  dist: number;
  eye: Vec3;
  /** subject transform rows [m0, m1, m2, translation] */
  M: number[][];
  centre: Vec3;
  drift: Float32Array;
  focus: number;
  /** focus distance (view depth of the subject); unset = 0.2 in front of the image centre */
  fd?: number;
}
/* world-space camera (stars and the air are the world; the image is moved by its transform M) */
export function camMats(C: Compiled, t: number, W: number, H: number): CamMats {
  const [az, el, dist, ty, roll, fov] = C.camAt(t),
    ce = Math.cos(el);
  const eye: Vec3 = [dist * Math.sin(az) * ce, ty + dist * Math.sin(el), dist * Math.cos(az) * ce];
  const V = lookAt(eye, [0, ty, 0], [Math.sin(roll) * Math.cos(az), Math.cos(roll), -Math.sin(roll) * Math.sin(az)]),
    Pm = persp((fov * Math.PI) / 180, W / H, 0.03, 80),
    M = C.motionAt(t);
  return {
    VP: mul4(Pm, V),
    pxs: H / (2 * Math.tan((fov * Math.PI) / 360)),
    dist,
    eye,
    M,
    centre: [M[0][3], M[1][3], M[2][3]],
    drift: new Float32Array(C.driftAt(t)),
    focus: C.val('focus', t),
  };
}
/** the camera position in the subject's own (untransformed) space */
const eyeLocal = (cm: CamMats) => {
  const M = cm.M,
    d = [0, 1, 2].map(i => cm.eye[i] - M[i][3]),
    s2 = M[0][0] ** 2 + M[1][0] ** 2 + M[2][0] ** 2 || 1;
  return [0, 1, 2].map(j => (M[0][j] * d[0] + M[1][j] * d[1] + M[2][j] * d[2]) / s2);
};
/** a world point → screen uv */
const project = (VP: Mat4, p: number[]) => {
  const x = VP[0] * p[0] + VP[4] * p[1] + VP[8] * p[2] + VP[12],
    y = VP[1] * p[0] + VP[5] * p[1] + VP[9] * p[2] + VP[13],
    w = VP[3] * p[0] + VP[7] * p[1] + VP[11] * p[2] + VP[15];
  return w > 0.05 ? [0.5 + (0.5 * x) / w, 0.5 + (0.5 * y) / w] : [0.5, 0.55];
};

/* Autofocus on the subject: the view depth of the target's focus point after depth relief (scaled ray-correctly, as in
   the shader's relief()) and the image's motion. With deep relief and spins the subject leaves the old fixed focus plane
   (0.2 in front of the image centre) and went soft; shapes and videos, which carry no focus point, keep that plane. */
const DREF = 3.2;
function focusDist(cm: CamMats, g: GpuTarget | undefined, depth: number): number {
  const fp = g?.fp;
  if (!fp) return cm.dist - 0.2;
  const z1 = fp[2] * depth,
    s = Math.max(DREF - z1, 0.2) / Math.max(DREF - fp[2], 0.2),
    q = [fp[0] * s, fp[1] * s, z1],
    M = cm.M,
    w = [0, 1, 2].map(i => M[i][0] * q[0] + M[i][1] * q[1] + M[i][2] * q[2] + M[i][3]),
    VP = cm.VP;
  return Math.max(0.1, VP[3] * w[0] + VP[7] * w[1] + VP[11] * w[2] + VP[15]); // clip w = view depth
}

export interface FrameOptions {
  /** motion-blur samples across the shutter */
  sub?: number;
  /** particles drawn */
  count?: number;
  fps?: number;
  /** draft: one evaluation, no motion blur */
  still?: boolean;
  /** supersampling: each pass renders its own slice of the shutter with its own particle jitter, all accumulated
      (passes × sub motion-blur segments, and the particle grain averages out). 1 = off. */
  passes?: number;
}
/** one evaluation instant: its buffer slot, camera, state and which systems evaluated */
interface Sample {
  slot: number;
  cm: CamMats;
  S: FrameState;
  formOK: boolean;
  emOK: boolean[];
}

/* one frame: evaluate every particle system at (sub+1) instants across the shutter; one streak segment per pair */
export function drawFrame(
  E: Engine,
  C: Compiled,
  TG: Record<string, GpuTarget>,
  t: number,
  { sub = 1, count = NMAX / 4, fps = 60, still = false, passes = 1 }: FrameOptions = {},
) {
  const [W, H] = E.size,
    sc = C.P.scene,
    S0 = C.stateAt(t),
    dt = still ? 0 : ((sc.shutter / 360 / fps) * S0.shut) / sub; // still = draft: one evaluation, no motion blur
  E.prepare(C);
  E.clear();
  const ems = C.emitters.filter(
    e =>
      t + 0.1 >= Math.min(e.t0, e.mode === 'explode' ? e.tBurst : e.t0) &&
      t - e.maxLife - 0.1 <= (e.mode === 'explode' ? e.tBurst : e.t1),
  );
  const srcFor = (e: CompiledEmitter, S: FrameState) =>
    e.type === 'layer' ? TG[S.mix > 0.5 ? S.b : S.a] || null : e.type === 'logo' ? TG.logo || null : null;
  const np = Math.max(1, Math.round(passes)),
    pdt = dt / np; // each pass covers 1/np of the exposure window, in sub segments
  for (let pass = 0; pass < np; pass++) {
    // ±1.25 particle spacings: wide enough to close the holes the hidden background-plate particles leave in a
    // subject (the "sandpaper" grain); narrower jitter barely helped, ±1.5 started to soften detail
    E.setJitter(np > 1 ? 2.5 * Math.sqrt(3 / count) : 0, pass + 1);
    drawPass(t - pass * sub * pdt, pdt, 1 / np, pass);
  }
  E.setJitter(0, 0);
  E.setSegment(0, 1);
  function drawPass(t1: number, sdt: number, pw: number, pass: number) {
    let prev: Sample | null = null,
      slot = 0;
    for (let j = 0; j <= sub; j++) {
      const tt = t1 - j * sdt,
        S = tt === t ? S0 : C.stateAt(tt),
        A = TG[S.a],
        B = TG[S.b],
        cm = camMats(C, tt, W, H),
        formOK = !!(A && B);
      cm.focus += S.fshift; // rack focus (defocus dissolve)
      if (A?.fp || B?.fp) {
        const k = C.val('depth', tt),
          m = smooth(S.mix);
        cm.fd = focusDist(cm, A, k) * (1 - m) + focusDist(cm, B, k) * m;
      }
      if (formOK) E.evalForm(slot, C, S, A, B, count, tt, eyeLocal(cm));
      const emOK = ems.map(e => {
        const src = srcFor(e, S);
        if ((e.type === 'layer' || e.type === 'logo') && !src) return false;
        return E.evalEmitter(e, slot, C, tt, src);
      });
      const drawPair = (
        cur: number,
        prv: number,
        c1: CamMats,
        c0: CamMats,
        ok1: Sample,
        ok0: Sample,
        segDt: number,
        wt: number,
      ) => {
        // depth compositing: the image's front surface at the newer instant hides what is behind it
        E.frontDepth(cur, C, c1, count, tt, ok1.formOK && ok0.formOK);
        E.beginDraw();
        const aper = S.aper * C.val('dof', tt) * (1 + S.defocus);
        E.drawStars(C, c1, c0, wt, aper);
        if (ok1.formOK && ok0.formOK) E.drawSet('form', cur, prv, C, c1, c0, count, wt, segDt, aper);
        ems.forEach((e, k) => {
          if (ok1.emOK[k] && ok0.emOK[k]) E.drawSet('emitter', cur, prv, C, c1, c0, e.pool, wt, segDt, aper, e);
        });
        E.endDraw();
      };
      const me: Sample = { slot, cm, S, formOK, emOK };
      if (sdt <= 0) {
        E.setSegment(0, 1);
        drawPair(slot, slot, cm, cm, me, me, 0, pw);
        break;
      }
      // segment index along the whole exposure (0 = newest): sparks taper once per frame, not once per segment
      E.setSegment(pass * sub + j - 1, np * sub);
      if (prev) drawPair(prev.slot, slot, prev.cm, cm, prev, me, sdt, pw / sub);
      prev = me;
      slot ^= 1;
    }
  }
  const c = camMats(C, t, W, H),
    M = c.M,
    core = [0, 0.1, 0.12],
    cw = [0, 1, 2].map(i => M[i][0] * core[0] + M[i][1] * core[1] + M[i][2] * core[2] + M[i][3]);
  // fade in from black at the start, out at the very end, and along the song fade-out if one is set
  const fade =
    smooth(t / 0.36) *
    (1 - smooth((t - (DUR - 1.5)) / 1.5)) *
    fadeOutGain(C.val('fadeStart', t), C.val('fadeLen', t), t);
  E.finish(C, t, fade, S0.flash, project(c.VP, cw), S0);
}
