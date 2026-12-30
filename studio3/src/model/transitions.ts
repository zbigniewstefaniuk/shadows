import { BEAT, clamp, smooth, easeIO, easeOut } from './song.ts';
import type { FrameState, Shaft, TransitionSpan } from './derive.ts';
import type { TransKind, Vec3 } from './types.ts';
import { isShapeSubject } from './elements.ts';
import {
  BEAM_TUNING,
  CLOUD_FLOW,
  CO2_TUNING,
  CRUMBLE_FLOW,
  CRUMBLE_TUNING,
  EMBER_FLOW,
  FILM_BURN_TUNING,
  INK_FLOW,
  INK_STRAGGLER_SHARE,
  PUSH_TUNING,
  RACK_FLOW,
  type FlowTuning,
  RACK_TUNING,
  SMOKE_TUNING,
  TORNADO_TUNING,
  WHIRL_TUNING,
} from '../constants.ts';

export const TRANSITION_FX = {
  none: 0,
  beam: 1,
  gust: 2,
  tornado: 3,
  co2: 4,
  push: 5,
  smoke: 6,
  ink: 7,
  filmburn: 8,
  rack: 9,
  crumble: 10,
  whirl: 11,
} as const;

const REFINED: ReadonlySet<TransKind> = new Set<TransKind>(['focus', 'light', 'ripple', 'slide']);
const KEEPS_PHOTO_COLOUR: ReadonlySet<TransKind> = new Set<TransKind>([
  'supernova',
  'beam',
  'gust',
  'tornado',
  'co2',
  'rack',
  'push',
  'crumble',
  'whirl',
]);
const photoShare = (subject: string) => (isShapeSubject(subject) ? 0 : 1);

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

const sweepEnvelope = (s: number, attack: number, release: number) =>
  smooth(s / attack) * (1 - smooth((s - (1 - release)) / release));

function lightBeam(frameState: FrameState, c: TransitionContext, r: TransitionSpan) {
  const mirror = r.v.mirror;
  const lo = 0.16;
  const hand = 0.04;
  const sweepShare = 1 - lo - hand - 0.02;
  burn(frameState, c, {
    sw: [0, 0, 0, 0.94],
    fl: [0.35 * mirror, 0.12, 0.2, 0.3],
    fo: 0,
    ign: 0,
    lo,
    hand,
    crest: 0.5,
    curl: 0.3,
  });
  const source: Vec3 = [-BEAM_TUNING.sourceX * mirror, BEAM_TUNING.sourceY, BEAM_TUNING.sourceZ];
  const cornerAngle = (x: number, y: number) => Math.atan2(x - source[0], source[1] - y);
  const corners = [-1, 1].flatMap(y =>
    [-1, 1].map(x => cornerAngle(x * BEAM_TUNING.sweepHalfWidth, y * BEAM_TUNING.sweepHalfHeight)),
  );
  const low = Math.min(...corners) - BEAM_TUNING.halfAngle;
  const high = Math.max(...corners) + BEAM_TUNING.halfAngle;
  const start = mirror > 0 ? low : high;
  const end = mirror > 0 ? high : low;
  const front = (c.s - 0.2 * lo) / sweepShare;
  const angle = start + front * (end - start);
  const power = sweepEnvelope(c.s, 0.1, 0.14);
  const reach = BEAM_TUNING.reach;
  frameState.fx = TRANSITION_FX.beam;
  frameState.fxAccent = r.accent ? 1 : 0;
  frameState.fxP = [source[0], source[1], start, end, angle, BEAM_TUNING.halfAngle, power, source[2]];
  frameState.shafts = [
    {
      from: source,
      to: [source[0] + Math.sin(angle) * reach, source[1] - Math.cos(angle) * reach, source[2]],
      widthFrom: BEAM_TUNING.lensWidth,
      widthTo: Math.tan(BEAM_TUNING.halfAngle) * reach,
      power: 0.55 * power,
      billow: 0,
    },
  ];
  frameState.rays = 1;
  frameState.turb = 0;
  frameState.glow = 0;
}

function gust(frameState: FrameState, c: TransitionContext, r: TransitionSpan) {
  const v = r.v;
  const [dx, dy] = rot(v.mirror, 0, v.angle * 0.3);
  burn(frameState, c, {
    sw: [dx, dy, 0, 0.92],
    fl: [dx, dy + 0.03, 0.1, 1.5],
    fo: 0,
    ign: 0,
    lo: 0.3,
    hand: 0.03,
    crest: 0.9,
    curl: 0.6,
    fz: 0.4,
  });
  frameState.fx = TRANSITION_FX.gust;
  frameState.fxAccent = r.accent ? 1 : 0;
  frameState.fxP = [dx, dy, 0, 0, 0, 0, 0, 0];
  frameState.turb = 0.35 * c.bell;
  frameState.shut = 1 + 1.4 * c.bell;
  frameState.glow = 0.2 * c.bell;
}

function tornado(frameState: FrameState, c: TransitionContext, r: TransitionSpan) {
  const v = r.v;
  const axisX = v.cx * 0.3;
  burn(frameState, c, {
    sw: [0, 0, 1, 0.75],
    swc: [axisX, -0.7],
    fl: [0, 0, 0, 1],
    fo: 0,
    ign: 0,
    lo: 0.5,
    hand: 0.12,
    crest: 0.25,
    curl: 0,
  });
  frameState.fx = TRANSITION_FX.tornado;
  frameState.fxAccent = r.accent ? 1 : 0;
  frameState.fxP = [
    axisX,
    0,
    TORNADO_TUNING.spin * v.mirror,
    TORNADO_TUNING.rise,
    TORNADO_TUNING.groundY,
    TORNADO_TUNING.topY,
    TORNADO_TUNING.baseRadius,
    TORNADO_TUNING.topRadius,
  ];
  frameState.turb = 0.1 * c.bell;
  frameState.shut = 1 + 0.8 * c.bell;
  frameState.glow = 0.25 * c.bell;
}

function co2Blast(frameState: FrameState, c: TransitionContext, r: TransitionSpan) {
  burn(frameState, c, {
    sw: [0, 0, 0, 0.85],
    fl: [0, 1.5, 0, 1.2],
    fo: 0,
    ign: 0,
    lo: 0.35,
    hand: 0.12,
    crest: 0.8,
    curl: 0.45,
  });
  const seconds = Math.max(0, c.t - r.tb);
  const shot = easeOut(seconds / CO2_TUNING.shotSeconds);
  const power = c.t < r.tb ? 0 : smooth(c.s / 0.03) * (1 - smooth((c.s - 0.3) / 0.4));
  const firstX = -0.5 * CO2_TUNING.spacing * (CO2_TUNING.jets - 1) + r.v.cx * 0.1;
  const shafts: Shaft[] = Array.from({ length: CO2_TUNING.jets }, (_, k) => {
    const x = firstX + k * CO2_TUNING.spacing;
    const height = CO2_TUNING.height * shot * (0.9 + 0.2 * ((k * 0.37 + r.v.seed) % 1));
    return {
      from: [x, CO2_TUNING.baseY, CO2_TUNING.baseZ],
      to: [x * (1 + CO2_TUNING.fan * height), CO2_TUNING.baseY + height, CO2_TUNING.baseZ],
      widthFrom: 0.02,
      widthTo: 0.06 + 0.14 * c.s,
      power: 1.1 * power,
      billow: 1,
    };
  });
  frameState.fx = TRANSITION_FX.co2;
  frameState.fxAccent = r.accent ? 1 : 0;
  frameState.fxP = [
    firstX,
    CO2_TUNING.spacing,
    CO2_TUNING.fan,
    CO2_TUNING.jets,
    CO2_TUNING.baseY,
    power,
    CO2_TUNING.baseZ,
    0,
  ];
  frameState.shafts = shafts;
  frameState.veil = c.t < r.tb ? 0 : 0.1 * smooth(c.s / 0.12) * (1 - smooth((c.s - 0.3) / 0.55));
  frameState.turb = 0.3 * c.bell;
  frameState.shut = 1 + 0.6 * c.bell;
}

const flowParams = (tuning: FlowTuning, r: TransitionSpan) => [
  tuning.largeScale,
  tuning.largeSpeed,
  tuning.smallScale,
  tuning.smallSpeed,
  ...tuning.drift,
  tuning.depthShare,
  tuning.evolve,
  r.tb,
  r.t1 - r.tb,
  tuning.stepSeconds,
  tuning.inertiaSeconds,
];

const springSettle = (x: number) => {
  const zeta = 0.45;
  const omega = 6.5;
  const damped = omega * Math.sqrt(1 - zeta * zeta);
  return (
    1 -
    Math.exp(-zeta * omega * x) * (Math.cos(damped * x) + (zeta / Math.sqrt(1 - zeta * zeta)) * Math.sin(damped * x))
  );
};

function rackFocus(frameState: FrameState, c: TransitionContext, r: TransitionSpan) {
  burn(frameState, c, {
    sw: [0, 0, 0, 0],
    fl: [0, 0, 0, 1],
    fo: 0,
    ign: 0,
    lo: 0.35,
    hand: 0.02,
    crest: 0,
    curl: 0,
    depthOrder: 1,
  });
  const peak = RACK_TUNING.peak;
  const pull = c.s < peak ? smooth(c.s / peak) : 1 - springSettle((c.s - peak) / (1 - peak));
  frameState.fshift = RACK_TUNING.focusTravel * pull;
  frameState.defocus = RACK_TUNING.defocus * Math.pow(Math.abs(pull), 1.2);
  frameState.fx = TRANSITION_FX.rack;
  frameState.fxP = [RACK_TUNING.bokehShare, RACK_TUNING.breath * pull, RACK_TUNING.nearLens, 0, 0, 0, 0, 0];
  frameState.flow = flowParams(RACK_FLOW, r);
  frameState.turb = 0;
  frameState.glow = 0;
}

function filmBurn(frameState: FrameState, c: TransitionContext, r: TransitionSpan) {
  const side = r.v.mirror;
  const originX = FILM_BURN_TUNING.originX * side;
  burn(frameState, c, {
    sw: [0, 0, 0, 0],
    fl: [0, 0, 0, 1],
    fo: 0,
    ign: 0,
    lo: 0.3,
    hand: 0.12,
    crest: 0,
    curl: 0,
  });
  const glow = smooth(c.s / 0.2) * (1 - smooth((c.s - 0.55) / 0.4));
  frameState.fx = TRANSITION_FX.filmburn;
  frameState.fxP = [
    originX,
    FILM_BURN_TUNING.originY,
    FILM_BURN_TUNING.reach,
    FILM_BURN_TUNING.emberShare,
    FILM_BURN_TUNING.rim,
    0,
    0,
    0,
  ];
  frameState.flow = flowParams(EMBER_FLOW, r);
  frameState.leak = [originX, FILM_BURN_TUNING.originY, 1.4 * glow, FILM_BURN_TUNING.power * glow];
  frameState.turb = 0;
  frameState.glow = 0;
}

function pushThrough(frameState: FrameState, c: TransitionContext, r: TransitionSpan) {
  burn(frameState, c, {
    sw: [0, 0, 1, 0.85],
    swc: [r.v.cx * 0.3, r.v.cy * 0.3],
    fl: [0, 0, 0, 1],
    fo: 0,
    ign: 0,
    lo: 0.42,
    hand: 0.05,
    crest: 0,
    curl: 0,
  });
  frameState.fx = TRANSITION_FX.push;
  frameState.fxP = [PUSH_TUNING.travel, PUSH_TUNING.coreDepth, 0, 0, 0, 0, 0, 0];
  frameState.flow = flowParams(CLOUD_FLOW, r);
  frameState.shut = 1 + 0.8 * c.bell;
  frameState.turb = 0;
  frameState.glow = 0;
}

function smoke(frameState: FrameState, c: TransitionContext) {
  burn(frameState, c, {
    sw: [0, 0, 0, 0.3],
    fl: [0, 0, 0, 1],
    fo: 0,
    ign: 0,
    lo: 0.45,
    hand: 0.15,
    crest: 0,
    curl: 0,
    depthOrder: 1,
  });
  frameState.fx = TRANSITION_FX.smoke;
  frameState.fxP = [SMOKE_TUNING.travel, SMOKE_TUNING.scale, SMOKE_TUNING.rise, 0, 0, 0, 0, 0];
  frameState.turb = 0;
  frameState.glow = 0;
}

function ink(frameState: FrameState, c: TransitionContext, r: TransitionSpan) {
  burn(frameState, c, {
    sw: [0, 0, 0, 0],
    fl: [0, 0, 0, 1],
    fo: 0,
    ign: 0,
    lo: 0.5,
    hand: 0.2,
    crest: 0,
    curl: 0,
  });
  frameState.fx = TRANSITION_FX.ink;
  frameState.flow = flowParams(INK_FLOW, r);
  frameState.fxP = [INK_STRAGGLER_SHARE, 0, 0, 0, 0, 0, 0, 0];
  frameState.turb = 0;
  frameState.glow = 0;
}

function crumble(frameState: FrameState, c: TransitionContext, r: TransitionSpan) {
  const [dx, dy] = rot(r.v.mirror, 0, r.v.angle * 0.3);
  burn(frameState, c, {
    sw: [-dx, -dy, 0, 0.7],
    fl: [0, 0, 0, 1],
    fo: 0,
    ign: 0,
    lo: 0.36,
    hand: 0.12,
    crest: 0,
    curl: 0,
  });
  frameState.fx = TRANSITION_FX.crumble;
  frameState.fxAccent = r.accent ? 1 : 0;
  frameState.fxP = [CRUMBLE_TUNING.strandShare, CRUMBLE_TUNING.arrivingStrandShare, 0, 0, 0, 0, 0, 0];
  frameState.flow = flowParams(
    { ...CRUMBLE_FLOW, drift: [CRUMBLE_TUNING.driftX * dx, CRUMBLE_TUNING.driftY + CRUMBLE_TUNING.driftX * dy] },
    r,
  );
  frameState.turb = 0;
  frameState.glow = 0;
}

function whirl(frameState: FrameState, c: TransitionContext, r: TransitionSpan) {
  burn(frameState, c, {
    sw: [0, 1, 0, 0.65],
    fl: [0, 0, 0, 1],
    fo: 0,
    ign: 0,
    lo: 0.3,
    hand: 0.12,
    crest: 0,
    curl: 0,
  });
  frameState.fx = TRANSITION_FX.whirl;
  frameState.fxAccent = r.accent ? 1 : 0;
  frameState.fxP = [WHIRL_TUNING.ribbonShare, WHIRL_TUNING.spin * r.v.mirror, 0, 0, 0, 0, 0, 0];
  frameState.turb = 0;
  frameState.glow = 0;
}

export function applyTransition(frameState: FrameState, r: TransitionSpan, c: TransitionContext): void {
  const { t, s, bell } = c;
  const v = r.v;
  const m = v.mirror;
  const photo = !(isShapeSubject(r.a) && isShapeSubject(r.b)) || REFINED.has(r.kind);
  const pre = (t - r.t0) / Math.max(0.01, r.tb - r.t0);
  frameState.seed = v.seed;
  if (KEEPS_PHOTO_COLOUR.has(r.kind) && !r.accent) frameState.ownColour = [photoShare(r.a), photoShare(r.b)];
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
    case 'beam':
      lightBeam(frameState, c, r);
      break;
    case 'gust':
      gust(frameState, c, r);
      break;
    case 'tornado':
      tornado(frameState, c, r);
      break;
    case 'co2':
      co2Blast(frameState, c, r);
      break;
    case 'rack':
      rackFocus(frameState, c, r);
      break;
    case 'filmburn':
      filmBurn(frameState, c, r);
      break;
    case 'push':
      pushThrough(frameState, c, r);
      break;
    case 'smoke':
      smoke(frameState, c);
      break;
    case 'ink':
      ink(frameState, c, r);
      break;
    case 'crumble':
      crumble(frameState, c, r);
      break;
    case 'whirl':
      whirl(frameState, c, r);
      break;
  }
}
