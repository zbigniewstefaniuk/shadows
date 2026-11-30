import { SECTIONS, SONG, WYHI_SONG, BEAT, clamp, dropStarts } from './song.ts';
import type {
  Anim,
  BoolSpec,
  CameraMove,
  Clip,
  ColorSpec,
  Emitter,
  Format,
  Key,
  LookKind,
  NumSpec,
  ParamGroup,
  ParamSpec,
  ParamValue,
  Project,
  Scene,
  SelectSpec,
  TransKind,
  Variant,
} from './types.ts';

/* ======================= catalogues ======================= */
export interface VariantInfo {
  title: string;
  accent: [number, number, number];
  hex: string;
}
export const VARIANTS: Record<Variant, VariantInfo> = {
  wyhi: { title: 'Where Your Heart Is', accent: [1, 0.07, 0.14], hex: '#ff2a3d' },
  experts: { title: 'Experts Only', accent: [0.62, 1, 0.2], hex: '#9dff3a' },
};
/** built-in subjects (titles, logo, nebula) by id */
export const ELEMENTS: Record<string, string> = {
  nebula: 'Particle nebula',
  title: 'Title · WHERE YOUR HEART IS',
  js: 'Title · JOHN SUMMIT',
  eo: 'Title · EXPERTS ONLY',
  logo: 'Experts Only logo',
  combo: 'Logo + Chicago shot inside',
};
export const TRANS: Record<TransKind, string> = {
  none: 'Soft morph',
  gather: 'Gather',
  dissolve: 'Dissolve upward',
  vortex: 'Vortex',
  stream: 'Stream',
  supernova: 'Supernova burst',
  focus: 'Defocus dissolve',
  light: 'Light sweep',
  ripple: 'Ripple',
  slide: 'Depth slide',
};
/** default transition lengths, beats */
export const TRANS_LEN: Record<TransKind, number> = {
  none: 8,
  gather: 6.4,
  dissolve: 8,
  vortex: 4,
  stream: 6,
  supernova: 5.2,
  focus: 8,
  light: 4,
  ripple: 4,
  slide: 4,
};
/** anticipation before the cut, beats */
export const TRANS_LEAD: Record<TransKind, number> = {
  none: 0,
  gather: 0,
  dissolve: 0,
  vortex: 1,
  stream: 0,
  supernova: 2,
  focus: 0,
  light: 0,
  ripple: 0,
  slide: 0,
};
export const LOOKS: Record<LookKind, { label: string; v: number[] }> = {
  // [mono, tint r, g, b, Color Vibrance boost]
  mono: { label: 'Black & white + accent', v: [1, 1, 1, 1, 0] },
  colour: { label: 'Colour', v: [0, 1, 1, 1, 0] },
  warm: { label: 'Warm', v: [0, 1.08, 1, 0.88, 0] },
  cool: { label: 'Cool', v: [0, 0.88, 1, 1.12, 0] },
  vibrance: { label: 'Color Vibrance', v: [0.6, 1, 1, 1, 0.9] },
};
/** a camera move: start / middle / end pose [elevation, distance, subject turn, fov, roll], orbit speed (rad/s) */
export interface CameraPreset {
  s: number[];
  m: number[];
  e: number[];
  az: number;
  label: string;
}
export const CAMP: Record<CameraMove, CameraPreset> = {
  drift: {
    s: [0.22, 10.5, 0, 46, 0],
    m: [0.16, 8.2, -0.05, 45, 0],
    e: [0.12, 6.2, -0.15, 43, 0],
    az: 0.035,
    label: 'Drift in',
  },
  push: {
    s: [0.1, 5.2, -0.2, 42, 0],
    m: [0.07, 4.0, 0, 41, 0],
    e: [0.04, 3.1, 0.22, 40, 0],
    az: 0.05,
    label: 'Push in',
  },
  'orbit-right': {
    s: [0.06, 3.3, -0.55, 40, 0],
    m: [0.03, 3.0, 0, 40, 0.01],
    e: [0.06, 2.9, 0.55, 40, 0],
    az: 0.075,
    label: 'Orbit right',
  },
  'orbit-left': {
    s: [0.06, 3.3, 0.55, 40, 0],
    m: [0.03, 3.0, 0, 40, -0.01],
    e: [0.06, 2.9, -0.55, 40, 0],
    az: -0.075,
    label: 'Orbit left',
  },
  'crane-down': {
    s: [0.42, 3.6, 0.3, 42, 0],
    m: [0.15, 3.1, 0, 41, 0],
    e: [-0.04, 2.8, -0.3, 40, 0],
    az: 0.05,
    label: 'Crane down',
  },
  'crane-up': {
    s: [-0.14, 2.9, -0.3, 40, 0],
    m: [0.08, 3.2, 0, 41, 0],
    e: [0.36, 3.6, 0.3, 42, 0],
    az: 0.05,
    label: 'Crane up',
  },
  'bullet-time': {
    s: [0.06, 2.9, 0.1, 40, 0],
    m: [0.14, 2.6, 0.4, 38, 0.03],
    e: [0.14, 2.35, 0.62, 37, 0.05],
    az: 0.32,
    label: 'Bullet time',
  },
  'swing-out': {
    s: [0.12, 2.4, 0.5, 37, 0.03],
    m: [0.24, 4.6, 0.1, 46, -0.05],
    e: [0.06, 3.1, -0.4, 41, 0],
    az: 0.11,
    label: 'Swing out',
  },
  'pull-out': {
    s: [0.08, 3.0, 0.2, 41, 0],
    m: [0.12, 4.3, 0, 42, 0],
    e: [0.16, 5.6, -0.3, 44, 0],
    az: 0.04,
    label: 'Pull out',
  },
  float: {
    s: [0.2, 4.4, 0.35, 39, 0],
    m: [0.14, 4.1, 0, 39, 0],
    e: [0.1, 3.9, -0.35, 40, 0],
    az: 0.035,
    label: 'Float',
  },
  'fly-in': {
    s: [0.04, 3.4, 0.1, 40, 0],
    m: [0.03, 2.6, 0.06, 46, 0.04],
    e: [0.06, 1.85, 0, 55, 0],
    az: 0.07,
    label: 'Fly in',
  },
  reveal: {
    // made for openings: a shape framed with room around it (~2/3 of the frame's width), then a slow push through it
    s: [0.05, 4.3, 0.12, 42, 0],
    m: [0.03, 3.4, 0.04, 41, 0.01],
    e: [0.01, 2.2, -0.03, 38, 0],
    az: 0.025,
    label: 'Reveal · push through',
  },
};
export const MPH = 20; // 1 scene unit per second = 20 mph (the subject is 2 units tall)

/* ======================= parameters =======================
   [key, label, min, max, step, unit, default, animatable] — or a select/color/bool spec */
const N = (
  key: string,
  label: string,
  min: number,
  max: number,
  step: number,
  unit: string,
  def: number,
  anim = false,
  help = '',
): NumSpec => ({ key, label, type: 'num', min, max, step, unit, def, anim, help });
const S = (key: string, label: string, options: Record<string, string>, def: string, help = ''): SelectSpec => ({
  key,
  label,
  type: 'select',
  options,
  def,
  help,
});
const C = (key: string, label: string, def: string): ColorSpec => ({ key, label, type: 'color', def });
const B = (key: string, label: string, def: boolean, help = ''): BoolSpec => ({ key, label, type: 'bool', def, help });

export const MOTION_PARAMS: NumSpec[] = [
  N('motion.rotY', 'Rotate Y (spin)', -1440, 1440, 1, '°', 0, true),
  N('motion.rotX', 'Rotate X (tilt)', -360, 360, 1, '°', 0, true),
  N('motion.rotZ', 'Rotate Z (roll)', -360, 360, 1, '°', 0, true),
  N('motion.posX', 'Position X', -4, 4, 0.01, '', 0, true),
  N('motion.posY', 'Position Y', -4, 4, 0.01, '', 0, true),
  N('motion.posZ', 'Position Z', -6, 4, 0.01, '', 0, true),
  N('motion.scale', 'Scale', 10, 400, 1, '%', 100, true),
];
export const SCENE_GROUPS: ParamGroup[] = [
  [
    'Image particles',
    [
      N(
        'size',
        'Particle size',
        0.4,
        3,
        0.05,
        '×',
        2.2,
        false,
        'Coverage only: light per particle stays constant. About 2.2 keeps the surface smooth enough to survive Instagram/TikTok compression (1.3 turned into blocky mush).',
      ),
      N('sizeVar', 'Size random', 0, 100, 1, '%', 30),
      N('depth', 'Depth relief', 0, 3, 0.05, '×', 1.2, true, 'How far the AI depth pushes particles forward.'),
      N(
        'thick',
        'Volume thickness',
        0,
        1,
        0.01,
        '',
        0.22,
        true,
        'Spreads particles through depth so the image has volume.',
      ),
      N('opacity', 'Opacity', 0, 100, 1, '%', 100, true),
      N(
        'fill',
        'Fill the frame',
        0,
        100,
        1,
        '%',
        50,
        false,
        'How close the camera comes to photos and videos: 100% = the image covers the vertical frame, 0% = the original distances (more dark space around it).',
      ),
      N(
        'feather',
        'Edge feather',
        0,
        0.5,
        0.01,
        '',
        0.24,
        false,
        'Photos and videos end in a soft fade just outside their border (into a mirrored margin) instead of a hard edge; the picture itself keeps full brightness.',
      ),
      N(
        'solid',
        'Solid subjects',
        0,
        100,
        5,
        '%',
        100,
        false,
        "Particles behind the image's front surface fade out, so the subject hides what is behind it (no ghosting). 0% = the old fully additive look.",
      ),
      B('faceCam', 'Face the camera', true, 'The image turns with orbiting cameras (2.5D photos look best).'),
    ],
  ],
  [
    'Motion push · video',
    [
      N(
        'push',
        'Push strength',
        0,
        3,
        0.05,
        '×',
        1,
        true,
        'Where the footage itself moves fast (arms, lights, crowd), its particles are thrown along the motion and settle back; slow motion barely moves them. Needs a clip baked with tools/make_flow.py.',
      ),
      N('pushSwirl', 'Push swirl', 0, 3, 0.05, '×', 0.6, true, 'How much thrown particles curl and eddy, like water.'),
      N('pushFade', 'Push fade', 0, 1, 0.05, '', 0.5, true, 'How much thrown particles thin out while they fly.'),
    ],
  ],
  [
    'Physics · falling off',
    [
      N(
        'grip',
        'Fall-off speed',
        5,
        150,
        1,
        'mph',
        55,
        true,
        'Particles hold on until the air speed they feel passes this — then they tear off.',
      ),
      N('gripVar', 'Grip variance', 0, 100, 1, '%', 55),
      N(
        'inherit',
        'Velocity from motion',
        0,
        200,
        1,
        '%',
        100,
        false,
        "Torn-off particles keep the image's motion: spin left and they fly left.",
      ),
      N('airRes', 'Air resistance', 0, 10, 0.05, '', 1.6),
      N('gravity', 'Gravity', -5, 5, 0.05, '', 0, true),
      N('life', 'Life', 0.3, 4, 0.05, 's', 1.4),
      N('lifeVar', 'Life random', 0, 100, 1, '%', 40),
      N('reform', 'Re-form time', 0.1, 2, 0.05, 's', 0.5),
      N(
        'debris',
        'Transition debris',
        0,
        100,
        1,
        '%',
        25,
        false,
        'Share of particles that fly as debris in transitions; the rest morph quietly.',
      ),
      N(
        'flow',
        'Transition flow',
        0,
        200,
        1,
        '%',
        100,
        false,
        'How far particles fly when one photo burns off and the next one condenses out of the air.',
      ),
    ],
  ],
  [
    'Wind',
    [
      N(
        'wind',
        'Wind speed',
        0,
        150,
        1,
        'mph',
        0,
        true,
        'Air moving past the image: strong wind strips particles even when the image is still.',
      ),
      S('windMode', 'Wind field', { directional: 'Directional', vortex: 'Vortex (twist)' }, 'directional'),
      N('windDir', 'Direction', -180, 180, 1, '°', -90, false, '0° = toward the camera, −90° = to the left.'),
      N('windElev', 'Elevation', -90, 90, 1, '°', 0),
    ],
  ],
  [
    'Turbulence field',
    [
      N('turb', 'Affect position', 0, 3, 0.05, '', 0.8, true),
      N('nscale', 'Scale', 0.2, 4, 0.05, '', 0.7),
      N('oct', 'Complexity', 1, 4, 1, 'oct', 2),
      N('evo', 'Evolution speed', 0, 2, 0.05, '', 0.35),
    ],
  ],
];
export const LOOK_GROUPS: ParamGroup[] = [
  [
    'Motion blur · depth of field',
    [
      N('shutter', 'Shutter angle', 0, 720, 5, '°', 180),
      N('dof', 'Depth of field', 0, 3, 0.05, '', 1, true),
      N('focus', 'Focus offset', -1.5, 1.5, 0.05, '', 0, true),
      N('fog', 'Depth fade', 0, 1, 0.05, '', 0.35),
    ],
  ],
  [
    'Lens',
    [
      N(
        'bloomSpread',
        'Glow spread',
        0,
        1,
        0.05,
        '',
        0.5,
        false,
        'Low: a tight glow hugging hot light. High: a wide haze.',
      ),
      N('ana', 'Anamorphic streaks', 0, 2, 0.05, '', 0.5, true, 'Horizontal lens streaks from the hottest light.'),
      N(
        'ca',
        'Chromatic aberration',
        0,
        2,
        0.05,
        '',
        0.35,
        false,
        'Colour fringes toward the frame edges, stronger on flashes.',
      ),
      N(
        'bokeh',
        'Bokeh discs',
        0,
        1,
        0.05,
        '',
        0.7,
        false,
        'Out-of-focus particles become lens discs with a bright rim.',
      ),
    ],
  ],
  [
    'Film grade',
    [
      N(
        'palette',
        'Palette',
        0,
        100,
        1,
        '%',
        85,
        true,
        'Pulls every clip into one palette: hues near the accent keep their colour, the rest fall toward black and white.',
      ),
      N(
        'split',
        'Split tone',
        0,
        100,
        1,
        '%',
        50,
        false,
        'Shadows lean cool and deep (obsidian), highlights warm white.',
      ),
    ],
  ],
  [
    'Color Vibrance',
    [
      N('vib', 'Vibrance', -100, 100, 1, '', 30),
      C('cvcol', 'Colorize', '#ff2a3d'),
      N('cvblend', 'Blend (all looks)', 0, 100, 1, '%', 0, true),
      N('hot', 'Hot highlights', 0, 1, 0.05, '', 0.6),
      N('exposure', 'Exposure', -2, 2, 0.05, 'EV', 0, true),
      N('bloom', 'Glow', 0, 2, 0.05, '', 1),
      N('stars', 'Star field', 0, 2, 0.05, '', 1),
    ],
  ],
  [
    'Colour by speed',
    [
      C('spdcol', 'Speed colour', '#ff2a3d'),
      N('spdamt', 'Amount', 0, 100, 1, '%', 80),
      N('spdlo', 'Starts at', 0, 4, 0.05, 'u/s', 0.4),
      N('spdhi', 'Full at', 0.2, 10, 0.05, 'u/s', 3),
      N(
        'spark',
        'Spark streaks',
        0,
        100,
        1,
        '%',
        70,
        false,
        'Fast particles thin into filaments with a white-hot head and a fading tail.',
      ),
    ],
  ],
  [
    'Easing · state changes',
    [N('ease', 'Change length', 0, 16, 1, 'beats', 4), N('infl', 'Ease influence', 0, 100, 1, '%', 66)],
  ],
  [
    'Music',
    [
      N(
        'pulse',
        'Beat pulse',
        0,
        100,
        1,
        '%',
        35,
        true,
        'The air swells into each new section and releases on its downbeat; the drops flash and throw a shockwave.',
      ),
      N(
        'fadeStart',
        'Song fade-out from bar',
        1,
        200,
        0.25,
        '',
        100,
        false,
        'The bar number on the ruler where the sound and the picture start fading out.',
      ),
      N(
        'fadeLen',
        'Song fade-out length',
        0,
        32,
        0.25,
        'bars',
        0,
        false,
        '0 = no fade. Applies to playback and to renders; after the fade the film is silent and black.',
      ),
    ],
  ],
];
export const EMITTER_GROUPS: ParamGroup[] = [
  [
    'Emission',
    [
      S(
        'type',
        'Emit from',
        {
          point: 'Point',
          box: 'Box',
          sphere: 'Sphere',
          disc: 'Disc / ring',
          layer: 'Layer (current image)',
          logo: 'Layer (logo outline)',
        },
        'point',
        'Layer: particles are born on the picture itself and move with it. Point / box / sphere / disc: a shape you place in the scene (drag it in the viewer).',
      ),
      S('mode', 'Emission', { continuous: 'Continuous (particles/sec)', explode: 'Explode (one burst)' }, 'continuous'),
      N('rate', 'Particles / second', 0, 60000, 10, '', 3000, true),
      N('burst', 'Burst particles', 1000, 262144, 1000, '', 40000),
      N('burstAt', 'Burst at bar', -1, 100, 0.25, 'bar', 22),
    ],
  ],
  [
    'Position & shape',
    [
      N(
        'posX',
        'Position X',
        -4,
        4,
        0.01,
        '',
        0,
        true,
        'Left / right. Easier: drag the emitter’s handle in the viewer.',
      ),
      N('posY', 'Position Y', -4, 4, 0.01, '', 0, true, 'Down / up. Easier: drag the emitter’s handle in the viewer.'),
      N(
        'posZ',
        'Position Z',
        -6,
        4,
        0.01,
        '',
        0,
        true,
        'Away / toward the camera. Shift-drag the handle in the viewer.',
      ),
      N('sizeX', 'Shape width', 0, 8, 0.05, '', 1),
      N('sizeY', 'Shape height', 0, 8, 0.05, '', 1),
      N('sizeZ', 'Shape depth', 0, 8, 0.05, '', 1),
    ],
  ],
  [
    'Direction & speed',
    [
      S(
        'dir',
        'Direction',
        {
          outwards: 'Outwards',
          uniform: 'Uniform',
          directional: 'Directional',
          disc: 'Disc',
          motion: 'Along layer motion',
          trail: 'Against motion (trail)',
        },
        'outwards',
        'Along layer motion: each particle leaves the way the layer is moving where it is born (a spinning layer flings them off tangentially).',
      ),
      N('dirX', 'Direction pitch', -90, 90, 1, '°', 90),
      N('dirY', 'Direction heading', -180, 180, 1, '°', 0),
      N(
        'spread',
        'Direction spread',
        0,
        100,
        1,
        '%',
        20,
        false,
        '0 = all particles leave the same way, 100 = any way.',
      ),
      N('vel', 'Speed', 0, 12, 0.05, 'u/s', 1.2, true, 'How fast particles leave (1 u/s = 20 mph).'),
      N('velVar', 'Speed random', 0, 100, 1, '%', 50),
      N(
        'inherit',
        'Carry layer motion',
        0,
        200,
        1,
        '%',
        0,
        false,
        'Particles keep this share of the speed the emitter (or the layer, for layer emitters) had when they were born.',
      ),
    ],
  ],
  [
    'Speed trigger',
    [
      S(
        'trigger',
        'Emit when',
        { always: 'Always', speed: 'Layer is moving fast' },
        'always',
        'Like holding on to a moving car: below the threshold nothing happens, above it particles fly off.',
      ),
      N(
        'trigMph',
        'Speed threshold',
        0,
        200,
        1,
        'mph',
        70,
        false,
        'The layer speed (its fastest point, wind not counted) where emission starts. The HUD shows the layer speed live.',
      ),
      N(
        'trigRamp',
        'Full rate after',
        0,
        80,
        1,
        'mph',
        10,
        false,
        'Emission ramps from nothing at the threshold to the full rate this many mph above it (0 = a hard switch). Explode bursts on the first crossing.',
      ),
    ],
  ],
  [
    'Particle',
    [
      N('life', 'Life', 0.2, 8, 0.05, 's', 2.5),
      N('lifeVar', 'Life random', 0, 100, 1, '%', 40),
      N('psize', 'Size', 0.2, 8, 0.05, '', 1.5),
      N('psizeVar', 'Size random', 0, 100, 1, '%', 50),
      N('opacity', 'Opacity', 0, 100, 1, '%', 80, true),
      S('opLife', 'Opacity over life', { fade: 'Fade out', inout: 'Fade in & out', constant: 'Constant' }, 'inout'),
      N('glow', 'Brightness', 0, 4, 0.05, '', 1, true),
    ],
  ],
  [
    'Size over life',
    [
      S(
        'sizeLife',
        'Size over life',
        { constant: 'Constant', grow: 'Grow', shrink: 'Shrink', pulse: 'Swell & fade', ramp: 'Custom ramp' },
        'shrink',
      ),
      N('sizeA', 'Size at birth', 0, 300, 1, '%', 100),
      N('sizeM', 'Size at middle', 0, 300, 1, '%', 60),
      N('sizeB', 'Size at death', 0, 300, 1, '%', 0),
      N('sizeMid', 'Middle at', 1, 99, 1, '% of life', 50),
      S(
        'sizeEase',
        'Ramp curve',
        { linear: 'Linear', smooth: 'Smooth', in: 'Ease in (late)', out: 'Ease out (early)' },
        'smooth',
      ),
    ],
  ],
  [
    'Colour over life',
    [
      S(
        'colorMode',
        'Colour',
        {
          single: 'Single colour',
          gradient: 'Over life (ramp)',
          layer: 'From layer',
          layerRamp: 'From layer → ramp',
        },
        'gradient',
        'From layer → ramp: particles are born with the picture’s colour and age into the ramp’s later colours.',
      ),
      S('colStops', 'Ramp stops', { 2: 'Two colours', 3: 'Three colours' }, '2'),
      C('color', 'Start colour', '#ffffff'),
      C('color3', 'Middle colour', '#ffb347'),
      C('color2', 'End colour', '#ff2a3d'),
      N('colMid', 'Middle at', 1, 99, 1, '% of life', 35),
      S(
        'colEase',
        'Ramp curve',
        { linear: 'Linear', smooth: 'Smooth', in: 'Ease in (late)', out: 'Ease out (early)' },
        'linear',
      ),
    ],
  ],
  [
    'Physics',
    [
      N(
        'gravity',
        'Gravity',
        -5,
        5,
        0.05,
        '',
        0,
        false,
        'Positive pulls down, negative makes particles rise (embers).',
      ),
      N(
        'airRes',
        'Air resistance',
        0,
        10,
        0.05,
        '',
        1,
        false,
        'How quickly particles slow down and drift with the air.',
      ),
      N('windAffect', 'Wind affect', 0, 200, 1, '%', 100, false, 'How much the scene wind carries them.'),
      N('turb', 'Turbulence', 0, 3, 0.05, '', 0.6, false, 'Swirling, smoke-like wander.'),
      N('nscale', 'Turbulence scale', 0.2, 4, 0.05, '', 0.8, false, 'Larger = finer, busier swirls.'),
    ],
  ],
];
export const ALL_SCENE_PARAMS: ParamSpec[] = [
  ...MOTION_PARAMS,
  ...SCENE_GROUPS.flatMap(g => g[1]),
  ...LOOK_GROUPS.flatMap(g => g[1]),
];
export const ALL_EMITTER_PARAMS: ParamSpec[] = EMITTER_GROUPS.flatMap(g => g[1]);
/** the spec for a parameter path ('size', 'motion.rotY', 'em:<id>.rate') */
export const paramSpec = (path: string): ParamSpec | undefined => {
  if (path.startsWith('em:')) {
    const k = path.split('.').slice(1).join('.');
    return ALL_EMITTER_PARAMS.find(p => p.key === k);
  }
  return ALL_SCENE_PARAMS.find(p => p.key === path);
};
/** every spec's default, keyed by parameter */
const defaultsOf = (specs: ParamSpec[]) => {
  const o: Record<string, ParamValue> = {};
  for (const p of specs) o[p.key] = p.def;
  return o;
};
export const sceneDefaults = (v: Variant): Scene => {
  // the specs cover every Scene field (types.ts lists the ones code reads by name)
  const o = defaultsOf(ALL_SCENE_PARAMS) as Scene;
  o.cvcol = VARIANTS[v].hex;
  o.spdcol = VARIANTS[v].hex;
  if (v === 'experts') {
    o.windMode = 'vortex';
  }
  return o;
};

/* ======================= emitter presets ======================= */
export type EmitterPreset = 'sparks' | 'dust' | 'embers' | 'ring' | 'logo' | 'shed' | 'flyoff';
/** an emitter fresh from a preset: placed and given an id by the store */
export type EmitterDraft = Omit<Emitter, 'id' | 'enabled' | 'start' | 'end'> & Partial<Emitter>;
// the emitter specs cover every Emitter parameter field
const em = (name: string, o: Partial<Emitter>): EmitterDraft =>
  Object.assign(defaultsOf(ALL_EMITTER_PARAMS) as unknown as EmitterDraft, { name }, o);
export const EMITTER_PRESETS: Record<EmitterPreset, (v: Variant) => EmitterDraft> = {
  sparks: v =>
    em('Sparks burst', {
      type: 'point',
      mode: 'explode',
      burst: 14000,
      dir: 'outwards',
      vel: 4.5,
      velVar: 70,
      life: 1.3,
      lifeVar: 50,
      psize: 1.1,
      sizeLife: 'shrink',
      opLife: 'fade',
      colorMode: 'gradient',
      color: '#ffffff',
      color2: VARIANTS[v].hex,
      airRes: 2.4,
      gravity: -1.2,
      turb: 0.5,
      glow: 1,
    }),
  dust: _v =>
    em('Dust drift', {
      type: 'box',
      rate: 1200,
      sizeX: 7,
      sizeY: 9,
      sizeZ: 5,
      posZ: -1,
      dir: 'uniform',
      vel: 0.08,
      velVar: 80,
      life: 7,
      lifeVar: 40,
      psize: 1.3,
      sizeLife: 'constant',
      opacity: 35,
      opLife: 'inout',
      colorMode: 'single',
      color: '#d8d6d0',
      airRes: 0.4,
      turb: 0.9,
      nscale: 0.5,
    }),
  embers: v =>
    em('Embers rising', {
      type: 'box',
      rate: 2400,
      posY: -1.4,
      sizeX: 3.5,
      sizeY: 0.4,
      sizeZ: 2.5,
      dir: 'directional',
      dirX: 90,
      spread: 18,
      vel: 1,
      velVar: 60,
      life: 3.2,
      psize: 1.2,
      sizeLife: 'shrink',
      opLife: 'inout',
      colorMode: 'gradient',
      color: '#ffd9a0',
      color2: VARIANTS[v].hex,
      gravity: 0.6,
      airRes: 0.8,
      turb: 0.9,
      glow: 1.3,
    }),
  ring: v =>
    em('Shockwave ring', {
      type: 'disc',
      mode: 'explode',
      burst: 30000,
      sizeX: 0.2,
      sizeY: 0,
      sizeZ: 0.2,
      dir: 'disc',
      dirX: 0,
      spread: 2,
      vel: 3.2,
      velVar: 12,
      life: 1.6,
      psize: 1.2,
      sizeLife: 'shrink',
      opLife: 'fade',
      colorMode: 'gradient',
      color: '#ffffff',
      color2: VARIANTS[v].hex,
      airRes: 1.6,
      turb: 0.3,
      glow: 1.4,
    }),
  logo: v =>
    em('Logo trace', {
      type: 'logo',
      rate: 9000,
      dir: 'uniform',
      vel: 0.25,
      velVar: 80,
      life: 1.6,
      psize: 0.9,
      sizeLife: 'shrink',
      opLife: 'inout',
      colorMode: 'gradient',
      color: '#ffffff',
      color2: VARIANTS[v].hex,
      turb: 0.7,
      glow: 1.2,
    }),
  shed: _v =>
    em('Image shed', {
      type: 'layer',
      rate: 7000,
      dir: 'uniform',
      vel: 0.35,
      velVar: 70,
      inherit: 100,
      life: 1.8,
      psize: 1,
      sizeLife: 'shrink',
      opLife: 'fade',
      colorMode: 'layer',
      windAffect: 100,
      turb: 0.8,
      glow: 1,
    }),
  flyoff: v =>
    em('Speed fly-off', {
      type: 'layer',
      rate: 12000,
      trigger: 'speed',
      trigMph: 70,
      trigRamp: 10,
      dir: 'motion',
      spread: 15,
      vel: 1.6,
      velVar: 60,
      inherit: 60,
      life: 1.6,
      lifeVar: 45,
      psize: 1.1,
      sizeLife: 'ramp',
      sizeA: 100,
      sizeM: 70,
      sizeB: 0,
      sizeMid: 40,
      sizeEase: 'smooth',
      opLife: 'fade',
      colorMode: 'layerRamp',
      colStops: '3',
      color3: '#ffffff',
      color2: VARIANTS[v].hex,
      colMid: 25,
      colEase: 'smooth',
      airRes: 1.4,
      turb: 0.7,
      glow: 1.2,
    }),
};
export const EMITTER_PRESET_LABELS: Record<EmitterPreset, string> = {
  sparks: 'Sparks burst',
  ring: 'Shockwave ring',
  embers: 'Embers rising',
  dust: 'Dust drift',
  logo: 'Logo trace',
  shed: 'Image shed',
  flyoff: 'Speed fly-off',
};

/* colour-over-life ramps the inspector offers as one-click starting points (start → middle → end) */
export const COLOR_RAMPS: { name: string; stops: [string, string, string] }[] = [
  { name: 'Spark', stops: ['#ffffff', '#ffd27a', '#ff2a3d'] },
  { name: 'Fire', stops: ['#fff4d6', '#ff8a1f', '#6a0b0b'] },
  { name: 'Ice', stops: ['#ffffff', '#8fd8ff', '#1b3d9a'] },
  { name: 'Neon', stops: ['#e9fbff', '#ff3df2', '#3a2bff'] },
  { name: 'Ash', stops: ['#ffffff', '#9a9a9a', '#1a1a1a'] },
  { name: 'Gold', stops: ['#fffbe8', '#ffc843', '#7a4a00'] },
];
/* size-over-life ramp shapes (birth, middle, death %, middle at %) */
export const SIZE_RAMPS: { name: string; v: [number, number, number, number] }[] = [
  { name: 'Shrink', v: [100, 60, 0, 50] },
  { name: 'Grow', v: [20, 70, 100, 50] },
  { name: 'Pop', v: [0, 140, 30, 15] },
  { name: 'Swell', v: [10, 100, 10, 50] },
  { name: 'Linger', v: [100, 95, 0, 85] },
];

/* ======================= default project ======================= */
/** v2's speed column, now a wind track */
type V2Speed = 'still' | 'cruise' | 'fast' | 'overdrive' | 'accel' | 'brake';
/** one section of the default edit */
type Row = [subject: string, trans: TransKind, camera: CameraMove, look: LookKind, wind: V2Speed];
const ROWS: Record<Variant, Row[]> = {
  wyhi: [
    ['nebula', 'none', 'drift', 'mono', 'still'],
    ['title', 'gather', 'push', 'mono', 'cruise'],
    ['p1', 'gather', 'orbit-right', 'mono', 'cruise'],
    ['p1', 'none', 'bullet-time', 'mono', 'still'],
    ['p6', 'supernova', 'swing-out', 'vibrance', 'fast'],
    ['p5', 'vortex', 'crane-down', 'colour', 'overdrive'],
    ['v1', 'stream', 'orbit-left', 'colour', 'fast'],
    ['logo', 'gather', 'pull-out', 'vibrance', 'brake'],
    ['p7', 'dissolve', 'float', 'warm', 'still'],
    ['p3', 'gather', 'orbit-right', 'mono', 'cruise'],
    ['p9', 'gather', 'float', 'cool', 'cruise'],
    ['p8', 'vortex', 'orbit-left', 'colour', 'still'],
    ['p1', 'gather', 'fly-in', 'mono', 'accel'],
    ['combo', 'supernova', 'swing-out', 'vibrance', 'overdrive'],
  ],
  experts: [
    ['nebula', 'none', 'drift', 'cool', 'still'],
    ['eo', 'gather', 'push', 'vibrance', 'cruise'],
    ['logo', 'gather', 'orbit-right', 'vibrance', 'cruise'],
    ['logo', 'none', 'bullet-time', 'vibrance', 'still'],
    ['p9', 'supernova', 'swing-out', 'colour', 'fast'],
    ['p8', 'vortex', 'crane-down', 'colour', 'overdrive'],
    ['v1', 'stream', 'orbit-left', 'cool', 'fast'],
    ['logo', 'gather', 'pull-out', 'vibrance', 'brake'],
    ['p7', 'dissolve', 'float', 'warm', 'still'],
    ['v3', 'gather', 'orbit-right', 'colour', 'cruise'],
    ['p5', 'gather', 'float', 'colour', 'cruise'],
    ['eo', 'vortex', 'orbit-left', 'vibrance', 'still'],
    ['logo', 'gather', 'fly-in', 'vibrance', 'accel'],
    ['combo', 'supernova', 'swing-out', 'vibrance', 'overdrive'],
  ],
};
/** mph of air past the image at the start / end of a section (subtle) */
const V2_WIND: Record<V2Speed, [number, number]> = {
  still: [0, 0],
  cruise: [5, 5],
  fast: [14, 14],
  overdrive: [44, 44],
  accel: [5, 40],
  brake: [40, 3],
};
let idSeq = 0;
export const uid = (prefix: string) => `${prefix}${Date.now().toString(36)}${(idSeq++).toString(36)}`;
const mkClip = (start: number, end: number, r: Row): Clip => ({
  id: uid('c'),
  start,
  end,
  subject: r[0],
  camera: r[2],
  look: r[3],
  trans: { kind: r[1], beats: TRANS_LEN[r[1]], lead: TRANS_LEAD[r[1]], debris: null },
});
const mkKey = (t: number, v: number, o: number, i: number): Key => ({ id: uid('k'), t, v, interp: 'ease', o, i });
function windKeysFromRows(rows: Row[]): Key[] {
  const keys: Key[] = [];
  const inf = 0.66;
  SECTIONS.forEach(([a, b], k) => {
    const w = V2_WIND[rows[k][4]] || V2_WIND.still;
    const s = k === 0 ? a : a + 1;
    keys.push(mkKey(s, w[0], rows[k][4] === 'accel' ? 0.82 : inf, inf));
    keys.push(mkKey(b - 0.25, w[1], inf, rows[k][4] === 'accel' ? 0.04 : inf));
  });
  // drop redundant keys (same value as both neighbours)
  return keys.filter((k, i) => i === 0 || i === keys.length - 1 || !(keys[i - 1].v === k.v && keys[i + 1].v === k.v));
}
export function projectFromRows(variant: Variant, rows: Row[], sceneOverride: Partial<Scene> | null = null): Project {
  const clips = SECTIONS.map(([a, b], k) => mkClip(a, b, rows[k]));
  const anim: Anim = { wind: windKeysFromRows(rows) };
  const scene: Scene = Object.assign(sceneDefaults(variant), sceneOverride || {});
  // a few sample motions so the physics is visible out of the box: the last build into a drop spins up two
  // full turns and lands face-on on the drop; sparks burst on the first drop; dust drifts through the first breakdown
  const build = SECTIONS.find(
    (s, k) => s[3] === 'build' && SECTIONS[k + 1]?.[3] === 'drop' && !SECTIONS.slice(k + 2).some(x => x[3] === 'build'),
  );
  if (build) anim['motion.rotY'] = [mkKey(build[0], 0, 0.85, 0.05), mkKey(build[1], -720, 0.1, 0.7)];
  const emitters: Emitter[] = [];
  const firstDrop = dropStarts()[0];
  if (firstDrop !== undefined)
    emitters.push({
      ...EMITTER_PRESETS.sparks(variant),
      id: uid('e'),
      enabled: true,
      start: firstDrop - 0.5,
      end: firstDrop + 2,
      burstAt: firstDrop,
    });
  const breakdown = SECTIONS.findIndex(s => s[3] === 'breakdown');
  if (breakdown >= 0) {
    let last = breakdown;
    while (SECTIONS[last + 1]?.[3] === 'breakdown') last++;
    emitters.push({
      ...EMITTER_PRESETS.dust(variant),
      id: uid('e'),
      enabled: true,
      start: SECTIONS[breakdown][0],
      end: SECTIONS[last][1],
    });
  }
  return { version: 3, variant, clips, anim, scene, emitters, snap: 'beat', format: { ...PHONE } };
}
/** a first edit for any song, one clip per section, chosen by what the section does */
function rowsForSong(v: Variant): Row[] {
  const subjects = [...new Set(ROWS[v].map(r => r[0]))].filter(s => s !== 'nebula');
  let next = 0;
  const subject = () => subjects[next++ % subjects.length];
  return SECTIONS.map(([, , , kind], k): Row => {
    const after = SECTIONS[k - 1]?.[3];
    if (k === 0) return ['nebula', 'none', 'drift', 'mono', 'still'];
    if (kind === 'gap') return [v === 'wyhi' ? 'title' : 'eo', 'none', 'float', 'vibrance', 'still'];
    if (kind === 'build') return [subject(), 'gather', 'fly-in', 'mono', 'accel'];
    if (kind === 'drop')
      return after === 'drop'
        ? [subject(), k % 2 ? 'vortex' : 'stream', 'orbit-left', 'colour', 'fast']
        : [subject(), 'supernova', 'swing-out', 'vibrance', 'overdrive'];
    if (kind === 'breakdown') return [subject(), 'dissolve', 'float', 'warm', after === 'drop' ? 'brake' : 'still'];
    if (kind === 'outro') return ['logo', 'gather', 'pull-out', 'vibrance', 'brake'];
    return [subject(), 'gather', k % 2 ? 'orbit-right' : 'push', 'cool', 'cruise'];
  });
}
/** the film's own song keeps its hand-made edit; any other song gets one cut to its sections */
export const defaultProject = (v: Variant) =>
  projectFromRows(v, SONG.id === WYHI_SONG.id && SECTIONS.length === ROWS[v].length ? ROWS[v] : rowsForSong(v));

/* ======================= output formats ======================= */
/** the film's own frame: vertical 1080×1920 */
export const PHONE: Format = { w: 1080, h: 1920 };
export interface FormatPreset {
  label: string;
  /** the ratio as people say it */
  ratio: string;
  w: number;
  h: number;
  /** shown in the quick switch (the rest live in the ⋯ menu) */
  quick?: boolean;
}
export const FORMAT_PRESETS: Record<string, FormatPreset> = {
  phone: { label: 'Phone', ratio: '9:16', w: 1080, h: 1920, quick: true },
  desktop: { label: 'Desktop', ratio: '16:9', w: 1920, h: 1080, quick: true },
  square: { label: 'Square', ratio: '1:1', w: 1080, h: 1080, quick: true },
  portrait: { label: 'Portrait feed', ratio: '4:5', w: 1080, h: 1350 },
  cinema: { label: 'Cinema', ratio: '2.39:1', w: 2560, h: 1072 },
  phone4k: { label: 'Phone 4K', ratio: '9:16', w: 2160, h: 3840 },
  desktop4k: { label: 'Desktop 4K', ratio: '16:9', w: 3840, h: 2160 },
};
/** the smallest and largest edge a custom format may have (H.264 needs even sizes) */
export const FORMAT_MIN = 256,
  FORMAT_MAX = 4096;
/** a size the encoders accept: even, within FORMAT_MIN..FORMAT_MAX */
export const evenSize = (n: number) => clamp(Math.round(n / 2) * 2, FORMAT_MIN, FORMAT_MAX);
/** the preset this format is, if any */
export const formatPreset = (f: Format) =>
  Object.entries(FORMAT_PRESETS).find(([, p]) => p.w === f.w && p.h === f.h)?.[0] ?? null;
/** "16:9", "4:5"… or the reduced ratio of a custom size */
export function ratioLabel(f: Format) {
  const key = formatPreset(f);
  if (key) return FORMAT_PRESETS[key].ratio;
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a),
    g = gcd(f.w, f.h);
  return f.w / g <= 64 ? `${f.w / g}:${f.h / g}` : (f.w / f.h).toFixed(2) + ':1';
}

/* ======================= reading untrusted data (files, storage, v2) ======================= */
type Loose = Record<string, unknown>;
const isObj = (x: unknown): x is Loose => typeof x === 'object' && x !== null;
const isParamValue = (x: unknown): x is ParamValue =>
  typeof x === 'number' || typeof x === 'string' || typeof x === 'boolean';
/** finite once coerced to a number, like the global isFinite() */
const fin = (x: unknown) => Number.isFinite(Number(x));
/** x if it is one of the table's own keys, else the fallback */
const oneOf = <K extends string>(x: unknown, table: Record<K, unknown>, fallback: K): K =>
  typeof x === 'string' && Object.hasOwn(table, x) ? (x as K) : fallback;
const str = (x: unknown, fallback: string) => (typeof x === 'string' && x ? x : fallback);
/** a stored format, or the film's own vertical frame (projects saved before formats existed) */
const readFormat = (f: unknown): Format =>
  isObj(f) && fin(f.w) && fin(f.h) ? { w: evenSize(Number(f.w)), h: evenSize(Number(f.h)) } : { ...PHONE };

/* ======================= v2 → v3 ======================= */
const V2_DIRS: Record<string, [dir: number, mode: Scene['windMode']]> = {
  back: [180, 'directional'],
  left: [-90, 'directional'],
  right: [90, 'directional'],
  up: [0, 'directional'],
  vortex: [0, 'vortex'],
};
/** a studio v2 save → v3 project, or null */
export function fromV2(e: unknown): Project | null {
  if (!isObj(e) || !Array.isArray(e.rows) || e.rows.length !== 14) return null;
  const v = oneOf(e.variant, VARIANTS, 'wyhi'),
    fx = isObj(e.fx) ? e.fx : {},
    sc: Partial<Scene> = {};
  for (const k of [
    'vib',
    'cvcol',
    'cvblend',
    'hot',
    'bloom',
    'spdcol',
    'spdamt',
    'spdlo',
    'spdhi',
    'shutter',
    'dof',
    'focus',
    'fog',
    'size',
    'turb',
    'nscale',
    'oct',
    'evo',
    'ease',
    'infl',
  ]) {
    const val = fx[k];
    if (isParamValue(val)) sc[k] = val;
  }
  const wind = typeof fx.wind === 'string' && Object.hasOwn(V2_DIRS, fx.wind) ? V2_DIRS[fx.wind] : null;
  if (wind) {
    sc.windDir = wind[0];
    sc.windMode = wind[1];
    if (fx.wind === 'up') sc.windElev = 90;
  }
  const rows = (e.rows as unknown[]).map((r): Row => {
    const c: unknown[] = Array.isArray(r) ? r : [];
    return [
      str(c[0], 'nebula'),
      oneOf(c[1], TRANS, 'none'),
      oneOf(c[2], CAMP, 'float'),
      oneOf(c[3], LOOKS, 'colour'),
      oneOf(c[4], V2_WIND, 'still'),
    ];
  });
  return projectFromRows(v, rows, sc);
}

/* ======================= validation (loading files / storage) ======================= */
/** validates anything loaded from a file or storage; null when it isn't a v3 project */
export function sanitize(p: unknown, mediaIds: string[] = []): Project | null {
  if (!isObj(p) || p.version !== 3 || !Array.isArray(p.clips) || !p.clips.length) return null;
  const v = oneOf(p.variant, VARIANTS, 'wyhi'),
    def = sceneDefaults(v),
    okSubj = (id: unknown): id is string => typeof id === 'string' && (id in ELEMENTS || mediaIds.includes(id));
  const clips = (p.clips as unknown[])
    .filter(isObj)
    .filter(c => fin(c.start) && fin(c.end) && Number(c.end) > Number(c.start))
    .map((c): Clip => {
      const tr = isObj(c.trans) ? c.trans : null;
      return {
        id: str(c.id, uid('c')),
        start: Number(c.start),
        end: Number(c.end),
        subject: okSubj(c.subject) ? c.subject : 'nebula',
        camera: oneOf(c.camera, CAMP, 'float'),
        look: oneOf(c.look, LOOKS, 'colour'),
        trans: {
          kind: oneOf(tr?.kind, TRANS, 'none'),
          beats: clamp(Number(tr?.beats) || 4, 0, 32),
          lead: clamp(Number(tr?.lead) || 0, 0, 8),
          debris: tr && fin(tr.debris) && tr.debris !== null ? clamp(Number(tr.debris), 0, 100) : null,
        },
      };
    })
    .sort((a, b) => a.start - b.start);
  if (!clips.length) return null;
  const scene: Scene = { ...def };
  if (isObj(p.scene))
    for (const k in def) {
      const val = p.scene[k];
      if (isParamValue(val) && typeof val === typeof def[k]) scene[k] = val;
    }
  const anim: Anim = {};
  if (isObj(p.anim))
    for (const k in p.anim) {
      const track = p.anim[k];
      if (Array.isArray(track) && (paramSpec(k) || k.startsWith('em:')))
        anim[k] = (track as unknown[])
          .filter(isObj)
          .filter(x => fin(x.t) && fin(x.v))
          .map((x): Key => ({
            id: str(x.id, uid('k')),
            t: Number(x.t),
            v: Number(x.v),
            interp: x.interp === 'linear' || x.interp === 'hold' ? x.interp : 'ease',
            o: clamp(Number(x.o) || 0, 0, 1),
            i: clamp(Number(x.i) || 0, 0, 1),
          }))
          .sort((a, b) => a.t - b.t);
    }
  const emitters = (Array.isArray(p.emitters) ? (p.emitters as unknown[]) : []).filter(isObj).map((e): Emitter => {
    const d = em(str(e.name, 'Emitter'), {}),
      fields = d as unknown as Record<string, ParamValue>;
    for (const k in fields) {
      const val = e[k];
      if (isParamValue(val) && typeof val === typeof fields[k]) fields[k] = val;
    }
    return {
      ...d,
      id: str(e.id, uid('e')),
      start: Number(e.start) || 0,
      end: Math.max((Number(e.start) || 0) + 0.25, Number(e.end) || 4),
      enabled: e.enabled !== false,
    };
  });
  return {
    version: 3,
    variant: v,
    clips,
    anim,
    scene,
    emitters,
    snap: p.snap === 'bar' || p.snap === 'off' ? p.snap : 'beat',
    format: readFormat(p.format),
  };
}
export const BEATS_PER_BAR = 4,
  beatsToBars = (b: number) => b / BEATS_PER_BAR,
  secPerBeat = BEAT;
