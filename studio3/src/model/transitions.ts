/* Transition choreography: what each transition kind does to the frame state at one instant, and a per-cut
   variation (noise seed, mirrored direction, sweep angle, radial centre) so two cuts of the same kind never look
   the same. Pure functions of (state, span, time): the compiled project stays seekable and frame-exact.

   Shader modes (FS_FORM): 0 = morph (shapes rearrange on arcs), 1 = burn off / condense along a wavefront.
   Two photos never morph into each other (their particle order is random, so a morph smears one across the other),
   except in the supernova, whose implosion hides the cross-over. */
import { BEAT, clamp, smooth, easeIO, easeOut } from './song.ts';
import type { FrameState, TransitionSpan } from './derive.ts';
import type { TransKind } from './types.ts';

/** elements that are pure shapes: two of them may morph into each other */
export const SHAPES: ReadonlySet<string> = new Set(['nebula', 'title', 'js', 'eo', 'logo']);

/** the calm, design-led kinds: always burn off / condense, never debris-heavy */
const REFINED: ReadonlySet<TransKind> = new Set<TransKind>(['focus', 'light', 'ripple', 'slide']);

/** per-cut variation, stable for a clip id */
export interface Variation {
  /** offsets the fractal noise: every cut burns in its own pattern */
  seed: number;
  /** alternates from cut to cut: flows, twists and sweeps go the other way */
  mirror: 1 | -1;
  /** small rotation of linear sweeps, radians */
  angle: number;
  /** centre of radial sweeps (subject space, x ±0.75, y ±1) */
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
  const h = hash(clipId),
    u = (k: number) => ((h >>> (k * 7)) & 1023) / 1023;
  return {
    seed: (h % 997) * 0.61,
    mirror: index % 2 ? -1 : 1,
    angle: (u(0) - 0.5) * 0.7,
    cx: (u(1) - 0.5) * 0.5,
    cy: 0.1 + (u(2) - 0.5) * 0.5,
  };
}

export interface TransitionContext {
  t: number;
  /** 0..1 from the cut to the end of the transition */
  s: number;
  /** sin(π s): 0 at both ends, 1 in the middle */
  bell: number;
  /** the scene's Transition flow, as a factor */
  flowK: number;
}

interface BurnStyle {
  /** wavefront: [dir x, dir y, radial mix (negative = edges first), amount] */
  sw: [number, number, number, number];
  /** centre of a radial wavefront */
  swc?: [number, number];
  /** flow: [x, y, z, strength] */
  fl: [number, number, number, number];
  /** push away from (or toward, negative) the core */
  fo: number;
  /** ignition flare as particles tear off */
  ign: number;
  /** one particle's flight, as a share of the transition */
  lo?: number;
  /** lag of B behind the front, share of the transition */
  hand?: number;
  /** light swell riding the wavefront */
  crest?: number;
  /** relief swell riding the wavefront, scene units */
  wave?: number;
  /** curl-noise share of the flow */
  curl?: number;
  /** depth parallax of the flow: near layers travel further */
  fz?: number;
  /** keeps this share of the kind's swirl */
  swirl?: number;
}
const rot = (x: number, y: number, a: number): [number, number] => {
  const c = Math.cos(a),
    s = Math.sin(a),
    rx = x * c - y * s,
    ry = x * s + y * c,
    l = Math.hypot(rx, ry) || 1;
  return [rx / l, ry / l];
};
function burn(S: FrameState, c: TransitionContext, st: BurnStyle) {
  S.mode = 1;
  S.local = 1;
  S.mix = c.s; // the per-particle easing lives in the shader
  S.sw = st.sw;
  S.swc = st.swc ?? [0, 0];
  S.fl = [st.fl[0], st.fl[1], st.fl[2], st.fl[3] * c.flowK];
  S.fo = st.fo;
  S.ign = st.ign;
  S.lo = st.lo ?? 0.32;
  S.hand = st.hand ?? 0.14;
  S.crest = st.crest ?? 0.25;
  S.wave = st.wave ?? 0;
  S.curl = st.curl ?? 1;
  S.fz = st.fz ?? 0;
  // the flow carries the particles; heavy turbulence would only make them hover as haze
  // (ambient drift lives in S.aTurb and keeps going for every particle)
  S.turb = 0.12 * c.bell;
  S.lift *= 0.3;
  S.swirl *= st.swirl ?? 0.3;
  S.glow *= 0.25;
}

/** applies the transition r (active at c.t) to the frame state S */
export function applyTransition(S: FrameState, r: TransitionSpan, c: TransitionContext): void {
  const { t, s, bell } = c,
    v = r.v,
    m = v.mirror,
    photo = !(SHAPES.has(r.a) && SHAPES.has(r.b)) || REFINED.has(r.kind),
    pre = (t - r.t0) / Math.max(0.01, r.tb - r.t0); // anticipation progress, before the cut
  S.seed = v.seed;
  if (r.intro) {
    // the opening: a dark void with a few motes, the ignition on the downbeat, the dust brightening as the logo forms
    S.dustK = t < r.tb ? 0.25 : 0.25 + 0.75 * smooth(s);
    if (t >= r.tb) S.flash = Math.max(S.flash, 0.75 * Math.exp(-(t - r.tb) * 5));
  }
  switch (r.kind) {
    case 'none': {
      S.mix = smooth(s);
      S.stagger = 0.7;
      S.turb += 0.18 * bell;
      S.glow = 0.12 * bell;
      if (photo) burn(S, c, { sw: [0, 0, 0, 0], fl: [0, 0.15, 0.1, 0.25], fo: 0.05, ign: 0.25, lo: 0.4, crest: 0.15 });
      break;
    }
    case 'gather': {
      S.mix = s;
      S.stagger = 0.55;
      S.turb += 0.5 * bell;
      S.swirl = 0.6 * bell * m;
      S.glow = 0.35 * bell;
      if (photo)
        burn(S, c, { sw: [0, 0, -1, 0.75], swc: [v.cx, v.cy], fl: [0, 0.25, 0.4, 0.75], fo: -0.35, ign: 0.75 });
      else {
        S.fl = [0, 0.05, 0.3, 0.3 * c.flowK]; // shapes rearrange on arcs that swing toward the lens
        S.ign = 0.6;
      }
      break;
    }
    case 'dissolve': {
      S.mix = smooth((s - 0.35) / 0.6);
      S.stagger = 0.6;
      S.lift = (photo ? 0.5 : 1.2) * bell;
      S.turb += 0.35 * bell;
      S.glow = 0.3 * bell;
      const [dx, dy] = rot(0, -1, v.angle * 0.5); // the top burns first (tilted per cut), embers rise
      if (photo) burn(S, c, { sw: [dx, dy, 0, 0.8], fl: [-dx * 0.2, 1.0, 0.15, 1.0], fo: 0.1, ign: 0.85 });
      break;
    }
    case 'vortex': {
      S.mix = s;
      // the anticipation swirl (0.6) carries on past the cut and fades, so the twist never jumps
      S.swirl = (t < r.tb ? 0.6 * pre * pre : 3.2 * bell + 0.6 * (1 - smooth(s / 0.2))) * m;
      S.turb += 0.3 * bell;
      S.glow = 0.6 * bell;
      S.shut = 1 + 0.5 * bell;
      if (photo)
        burn(S, c, {
          sw: [0, 0, 1, 0.75],
          swc: [v.cx * 0.6, v.cy * 0.6],
          fl: [0, 0.1, 0.2, 0.7],
          fo: 0.45,
          ign: 0.7,
          swirl: 1,
        }); // centre first, twisting out (clockwise or not, per cut)
      // before the cut nothing is in flight yet: the anticipation twist moves the whole image, then hands over
      if (photo) S.local = t < r.tb ? 0 : smooth(s / 0.15);
      break;
    }
    case 'stream': {
      S.mix = s;
      S.stagger = 0.6;
      S.turb += 0.9 * bell;
      S.lift = 0.25 * bell;
      S.swirl = 0.5 * bell * m;
      S.glow = 0.5 * bell;
      S.shut = 1 + 0.4 * bell;
      const [dx, dy] = rot(m, 0, v.angle * 0.4); // the leading edge goes first, carried off sideways
      if (photo) burn(S, c, { sw: [-dx, -dy, 0, 0.8], fl: [dx, 0.12 + dy, 0.25, 1.1], fo: 0, ign: 0.7 });
      break;
    }
    case 'supernova': {
      if (t < r.tb) {
        S.collapse = 0.45 * pre * pre;
        S.swirl = 1.5 * pre * pre;
        S.glow = 0.4 * pre * pre;
        S.turb += 0.1 * pre;
      } else {
        const dt = t - r.tb,
          env = s < 0.08 ? easeOut(s / 0.08) : 1 - easeIO((s - 0.08) / 0.92);
        S.collapse = 0.45 * (1 - smooth(s / 0.05));
        S.burst = 1.3 * env;
        S.mix = clamp((s - 0.15) / 0.6, 0, 1);
        S.stagger = 0.35;
        S.turb += 0.6 * bell;
        S.swirl = 0.4 * bell * m;
        S.glow = 0.3 * env + 0.1 * bell; // brightness comes from speed (white-hot sparks), not from a global gain
        S.shut = 1 + 0.2 * env; // short streaks: the sparks read as filaments, not a zoom-blur smear
        S.ring = Math.exp(-dt * 1.6) * (1 - smooth(dt / (3 * BEAT)));
        S.ringR = 0.25 + 4.2 * easeOut(dt / (2 * BEAT));
        S.flash = Math.exp(-dt * 5.5);
        S.dip = 0.3 * (1 - Math.exp(-dt * 12)) * Math.exp(-dt * 1.5); // the eye adapts after the flash
      }
      break;
    }
    /* ---- refined kinds: light, focus and depth do the work, not debris ---- */
    case 'focus': {
      // rack focus: A melts into lens bokeh, the images cross inside the blur, B pulls sharp
      const d = Math.pow(bell, 1.3);
      S.stagger = 0.35;
      S.defocus = 8 * d;
      S.fshift = (m > 0 ? 1.3 : -0.7) * d; // focus racks past the subject (far, or near, per cut)
      burn(S, c, {
        sw: [0, 0, 0, 0.15],
        fl: [0, 0.04, 0.05, 0.08],
        fo: 0.02,
        ign: 0,
        lo: 0.5,
        hand: 0.04,
        crest: 0,
        curl: 0.5,
      });
      S.turb = 0;
      S.glow = 0;
      break;
    }
    case 'light': {
      // a soft band of light sweeps diagonally across; the new image is already there behind it
      const [dx, dy] = rot(-0.6 * m, -0.8, v.angle * 0.5);
      burn(S, c, {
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
      S.turb = 0;
      S.glow = 0;
      break;
    }
    case 'ripple': {
      // a ring of light and relief spreads from a point; the image changes as it passes
      burn(S, c, {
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
      S.turb = 0;
      S.glow = 0;
      break;
    }
    case 'slide': {
      // the image slides off in its depth layers (near ones faster: real parallax), the next slides in behind
      const [dx, dy] = rot(m, 0, v.angle * 0.25);
      burn(S, c, {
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
      S.turb = 0;
      S.glow = 0;
      S.shut = 1 + 0.6 * bell;
      break;
    }
  }
}
