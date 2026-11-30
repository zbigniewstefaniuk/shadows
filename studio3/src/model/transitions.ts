import { BEAT, clamp, smooth, easeIO, easeOut } from './song.ts';
import type { FrameState, TransitionSpan } from './derive.ts';
import type { TransKind } from './types.ts';

const SHAPES: ReadonlySet<string> = new Set(['nebula', 'title', 'js', 'eo', 'logo']);

const REFINED: ReadonlySet<TransKind> = new Set<TransKind>(['focus', 'light', 'ripple', 'slide']);

export interface Variation {
  seed: number;
  mirror: 1 | -1;
  angle: number;
  cx: number;
  cy: number;
}
const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};
export function variationFor(clipId: string, index: number): Variation {
  const h = hash(clipId);
  const u = (k: number) => ((h >>> (k * 7)) & 1023) / 1023;
  return {
    seed: (h % 997) * 0.61,
    mirror: index % 2 ? -1 : 1,
    angle: (u(0) - 0.5) * 0.7,
    cx: (u(1) - 0.5) * 0.5,
    cy: 0.1 + (u(2) - 0.5) * 0.5,
  };
}

interface TransitionContext {
  t: number;
  s: number;
  bell: number;
  flowK: number;
}

interface BurnStyle {
  sw: [number, number, number, number];
  swc?: [number, number];
  fl: [number, number, number, number];
  fo: number;
  ign: number;
  lo?: number;
  hand?: number;
  crest?: number;
  wave?: number;
  curl?: number;
  fz?: number;
  swirl?: number;
  depthOrder?: number;
}
const rot = (x: number, y: number, a: number): [number, number] => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const rx = x * c - y * s;
  const ry = x * s + y * c;
  const l = Math.hypot(rx, ry) || 1;
  return [rx / l, ry / l];
};
function burn(frameState: FrameState, c: TransitionContext, st: BurnStyle) {
  frameState.mode = 1;
  frameState.local = 1;
  frameState.mix = c.s;
  frameState.sw = st.sw;
  frameState.swc = st.swc ?? [0, 0];
  frameState.fl = [st.fl[0], st.fl[1], st.fl[2], st.fl[3] * c.flowK];
  frameState.fo = st.fo;
  frameState.ign = st.ign;
  frameState.lo = st.lo ?? 0.32;
  frameState.hand = st.hand ?? 0.14;
  frameState.crest = st.crest ?? 0.25;
  frameState.wave = st.wave ?? 0;
  frameState.curl = st.curl ?? 1;
  frameState.fz = st.fz ?? 0;
  frameState.depthOrder = st.depthOrder ?? 0;
  frameState.turb = 0.12 * c.bell;
  frameState.lift *= 0.3;
  frameState.swirl *= st.swirl ?? 0.3;
  frameState.glow *= 0.25;
}

export function applyTransition(frameState: FrameState, r: TransitionSpan, c: TransitionContext): void {
  const { t, s, bell } = c;
  const v = r.v;
  const m = v.mirror;
  const photo = !(SHAPES.has(r.a) && SHAPES.has(r.b)) || REFINED.has(r.kind);
  const pre = (t - r.t0) / Math.max(0.01, r.tb - r.t0);
  frameState.seed = v.seed;
  if (r.intro) {
    frameState.dustK = t < r.tb ? 0.25 : 0.25 + 0.75 * smooth(s);
    if (t >= r.tb) frameState.flash = Math.max(frameState.flash, 0.75 * Math.exp(-(t - r.tb) * 5));
  }
  switch (r.kind) {
    case 'none': {
      frameState.mix = smooth(s);
      frameState.stagger = 0.7;
      frameState.turb += 0.18 * bell;
      frameState.glow = 0.12 * bell;
      if (photo) {
        burn(frameState, c, {
          sw: [0, 0, 0, 0],
          fl: [0, 0.08, 0.35, 0.5],
          fo: 0.12,
          ign: 0.12,
          lo: 0.42,
          hand: 0.3,
          crest: 0.1,
          curl: 0.6,
          depthOrder: 1,
        });
        frameState.defocus = 2.5 * bell;
      }
      break;
    }
    case 'gather': {
      frameState.mix = s;
      frameState.stagger = 0.55;
      frameState.turb += 0.5 * bell;
      frameState.swirl = 0.6 * bell * m;
      frameState.glow = 0.35 * bell;
      if (photo)
        burn(frameState, c, {
          sw: [0, 0, -1, 0.75],
          swc: [v.cx, v.cy],
          fl: [0, 0.25, 0.4, 0.75],
          fo: -0.35,
          ign: 0.75,
        });
      else {
        frameState.fl = [0, 0.05, 0.3, 0.3 * c.flowK];
        frameState.ign = 0.6;
      }
      break;
    }
    case 'dissolve': {
      frameState.mix = smooth((s - 0.35) / 0.6);
      frameState.stagger = 0.6;
      frameState.lift = (photo ? 0.5 : 1.2) * bell;
      frameState.turb += 0.35 * bell;
      frameState.glow = 0.3 * bell;
      const [dx, dy] = rot(0, -1, v.angle * 0.5);
      if (photo) burn(frameState, c, { sw: [dx, dy, 0, 0.8], fl: [-dx * 0.2, 1.0, 0.15, 1.0], fo: 0.1, ign: 0.85 });
      break;
    }
    case 'vortex': {
      frameState.mix = s;
      frameState.swirl = (t < r.tb ? 0.6 * pre * pre : 3.2 * bell + 0.6 * (1 - smooth(s / 0.2))) * m;
      frameState.turb += 0.3 * bell;
      frameState.glow = 0.6 * bell;
      frameState.shut = 1 + 0.5 * bell;
      if (photo)
        burn(frameState, c, {
          sw: [0, 0, 1, 0.75],
          swc: [v.cx * 0.6, v.cy * 0.6],
          fl: [0, 0.1, 0.2, 0.7],
          fo: 0.45,
          ign: 0.7,
          swirl: 1,
        });
      if (photo) frameState.local = t < r.tb ? 0 : smooth(s / 0.15);
      break;
    }
    case 'stream': {
      frameState.mix = s;
      frameState.stagger = 0.6;
      frameState.turb += 0.9 * bell;
      frameState.lift = 0.25 * bell;
      frameState.swirl = 0.5 * bell * m;
      frameState.glow = 0.5 * bell;
      frameState.shut = 1 + 0.4 * bell;
      const [dx, dy] = rot(m, 0, v.angle * 0.4);
      if (photo) burn(frameState, c, { sw: [-dx, -dy, 0, 0.8], fl: [dx, 0.12 + dy, 0.25, 1.1], fo: 0, ign: 0.7 });
      break;
    }
    case 'supernova': {
      if (t < r.tb) {
        frameState.collapse = 0.45 * pre * pre;
        frameState.swirl = 1.5 * pre * pre;
        frameState.glow = 0.4 * pre * pre;
        frameState.turb += 0.1 * pre;
      } else {
        const dt = t - r.tb;
        const env = s < 0.08 ? easeOut(s / 0.08) : 1 - easeIO((s - 0.08) / 0.92);
        frameState.collapse = 0.45 * (1 - smooth(s / 0.05));
        frameState.burst = 1.3 * env;
        frameState.mix = clamp((s - 0.15) / 0.6, 0, 1);
        frameState.stagger = 0.35;
        frameState.turb += 0.6 * bell;
        frameState.swirl = 0.4 * bell * m;
        frameState.glow = 0.3 * env + 0.1 * bell;
        frameState.shut = 1 + 0.2 * env;
        frameState.ring = Math.exp(-dt * 1.6) * (1 - smooth(dt / (3 * BEAT)));
        frameState.ringR = 0.25 + 4.2 * easeOut(dt / (2 * BEAT));
        frameState.flash = Math.exp(-dt * 5.5);
        frameState.dip = 0.3 * (1 - Math.exp(-dt * 12)) * Math.exp(-dt * 1.5);
      }
      break;
    }
    case 'focus': {
      const d = Math.pow(bell, 1.3);
      frameState.stagger = 0.35;
      frameState.defocus = 8 * d;
      frameState.fshift = (m > 0 ? 1.3 : -0.7) * d;
      burn(frameState, c, {
        sw: [0, 0, 0, 0.15],
        fl: [0, 0.04, 0.05, 0.08],
        fo: 0.02,
        ign: 0,
        lo: 0.5,
        hand: 0.04,
        crest: 0,
        curl: 0.5,
      });
      frameState.turb = 0;
      frameState.glow = 0;
      break;
    }
    case 'light': {
      const [dx, dy] = rot(-0.6 * m, -0.8, v.angle * 0.5);
      burn(frameState, c, {
        sw: [dx, dy, 0, 0.92],
        fl: [dx * 0.2, dy * 0.2, 0.15, 0.25],
        fo: 0,
        ign: 0,
        lo: 0.14,
        hand: 0.03,
        crest: 1.3,
        wave: 0.06,
        curl: 0.15,
      });
      frameState.turb = 0;
      frameState.glow = 0;
      break;
    }
    case 'ripple': {
      burn(frameState, c, {
        sw: [0, 0, 1, 0.95],
        swc: [v.cx * 0.6, v.cy],
        fl: [0, 0, 0.12, 0.25],
        fo: 0.12,
        ign: 0,
        lo: 0.18,
        hand: 0.03,
        crest: 0.55,
        wave: 0.32,
        curl: 0.2,
      });
      frameState.turb = 0;
      frameState.glow = 0;
      break;
    }
    case 'slide': {
      const [dx, dy] = rot(m, 0, v.angle * 0.25);
      burn(frameState, c, {
        sw: [-dx, -dy, 0, 0.85],
        fl: [dx, dy, 0, 1.3],
        fo: 0,
        ign: 0.12,
        lo: 0.3,
        hand: 0.06,
        crest: 0.2,
        curl: 0.15,
        fz: 1.2,
      });
      frameState.turb = 0;
      frameState.glow = 0;
      frameState.shut = 1 + 0.6 * bell;
      break;
    }
  }
}
