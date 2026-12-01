import {
  DEFAULT_ACCENT,
  DEFAULT_PALETTE,
  EMITTER_FOLLOW,
  EMITTER_LEGACY_TRIGGER,
  EMITTER_POOL_MAX,
  FORMAT_MAX,
  FORMAT_MIN,
  FORMAT_PRESETS,
  PARTICLE_LIFE_GROUP,
  PHONE_FORMAT,
  SPRAY_DEFAULT_AMOUNT,
  SPRAY_DEFAULT_LENGTH,
  SPRAY_DEFAULT_LIFE,
  SPRAY_DEFAULT_SENSITIVITY,
  SPRAY_SHORTEST_LIFE,
} from '../constants.ts';
import {
  CONSTANT_SIZE_CURVE,
  DEFAULT_SIZE_CURVE,
  defaultColorStops,
  defaultFallOff,
  readColorStops,
  readFallOff,
  readSizeCurve,
} from './lifeCurves.ts';
import { SECTIONS, SONG, WYHI_SONG, clamp, dropStarts } from './song.ts';
import type {
  Anim,
  BoolSpec,
  CameraMove,
  Clip,
  ColorSpec,
  Emitter,
  EmitterType,
  Format,
  Key,
  LookKind,
  NumSpec,
  ParamGroup,
  ParamSpec,
  ParamValue,
  Project,
  RateSource,
  Scene,
  SelectSpec,
  TransKind,
  Variant,
  VideoTrim,
} from './types.ts';

export interface VariantInfo {
  title: string;
  accent: [number, number, number];
  hex: string;
}
export const VARIANTS: Record<Variant, VariantInfo> = {
  wyhi: { title: 'Where Your Heart Is', accent: [1, 0.07, 0.14], hex: '#ff2a3d' },
  experts: { title: 'Experts Only', accent: [0.62, 1, 0.2], hex: '#9dff3a' },
};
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
  beam: 'Light beam',
  gust: 'Gust',
  tornado: 'Tornado',
  co2: 'CO2 blast',
  rack: 'Rack focus',
  filmburn: 'Film burn',
  push: 'Push-through',
  smoke: 'Smoke',
  ink: 'Ink',
};
const RETIRED_TRANS: ReadonlySet<TransKind> = new Set<TransKind>(['vortex', 'ripple', 'smoke']);
export const ACCENT_TRANS: ReadonlySet<TransKind> = new Set<TransKind>(['beam', 'gust', 'tornado', 'co2']);
export const transPicker = (current: TransKind): Partial<Record<TransKind, string>> =>
  Object.fromEntries(
    Object.entries(TRANS).filter(([kind]) => kind === current || !RETIRED_TRANS.has(kind as TransKind)),
  );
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
  beam: 6,
  gust: 6,
  tornado: 8,
  co2: 6,
  rack: 8,
  filmburn: 6,
  push: 6,
  smoke: 8,
  ink: 12,
};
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
  beam: 0,
  gust: 0,
  tornado: 0,
  co2: 0,
  rack: 0,
  filmburn: 0,
  push: 0,
  smoke: 0,
  ink: 0,
};
export const LOOKS: Record<LookKind, { label: string; v: number[] }> = {
  mono: { label: 'Black & white + accent', v: [1, 1, 1, 1, 0] },
  colour: { label: 'Colour', v: [0, 1, 1, 1, 0] },
  warm: { label: 'Warm', v: [0, 1.08, 1, 0.88, 0] },
  cool: { label: 'Cool', v: [0, 0.88, 1, 1.12, 0] },
  vibrance: { label: 'Color Vibrance', v: [0.6, 1, 1, 1, 0.9] },
};
interface CameraPreset {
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
    s: [0.05, 4.3, 0.12, 42, 0],
    m: [0.03, 3.4, 0.04, 41, 0.01],
    e: [0.01, 2.2, -0.03, 38, 0],
    az: 0.025,
    label: 'Reveal · push through',
  },
};

const numberParam = (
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
const selectParam = (
  key: string,
  label: string,
  options: Record<string, string>,
  def: string,
  help = '',
): SelectSpec => ({
  key,
  label,
  type: 'select',
  options,
  def,
  help,
});
const colorParam = (key: string, label: string, def: string): ColorSpec => ({ key, label, type: 'color', def });
const toggleParam = (key: string, label: string, def: boolean, help = ''): BoolSpec => ({
  key,
  label,
  type: 'bool',
  def,
  help,
});

export const MOTION_PARAMS: NumSpec[] = [
  numberParam('motion.rotY', 'Rotate Y (spin)', -1440, 1440, 1, '°', 0, true),
  numberParam('motion.rotX', 'Rotate X (tilt)', -360, 360, 1, '°', 0, true),
  numberParam('motion.rotZ', 'Rotate Z (roll)', -360, 360, 1, '°', 0, true),
  numberParam('motion.posX', 'Position X', -4, 4, 0.01, '', 0, true),
  numberParam('motion.posY', 'Position Y', -4, 4, 0.01, '', 0, true),
  numberParam('motion.posZ', 'Position Z', -6, 4, 0.01, '', 0, true),
  numberParam('motion.scale', 'Scale', 10, 400, 1, '%', 100, true),
];
export const SCENE_GROUPS: ParamGroup[] = [
  {
    title: 'Image particles',
    params: [
      numberParam(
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
      numberParam('sizeVar', 'Size random', 0, 100, 1, '%', 30),
      numberParam(
        'depth',
        'Depth relief',
        0,
        3,
        0.05,
        '×',
        1.2,
        true,
        'How far the AI depth pushes particles forward.',
      ),
      numberParam(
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
      numberParam('opacity', 'Opacity', 0, 100, 1, '%', 100, true),
      numberParam(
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
      numberParam(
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
      numberParam(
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
      toggleParam('faceCam', 'Face the camera', true, 'The image turns with orbiting cameras (2.5D photos look best).'),
    ],
  },
  {
    title: 'Motion push · video',
    params: [
      numberParam(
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
      numberParam(
        'pushSwirl',
        'Push swirl',
        0,
        3,
        0.05,
        '×',
        0.6,
        true,
        'How much thrown particles curl and eddy, like water.',
      ),
      numberParam(
        'pushFade',
        'Push fade',
        0,
        1,
        0.05,
        '',
        0.5,
        true,
        'How much thrown particles thin out while they fly.',
      ),
    ],
  },
  {
    title: 'Motion spray · video',
    params: [
      numberParam(
        'spray',
        'Spray amount',
        0,
        100,
        1,
        '%',
        SPRAY_DEFAULT_AMOUNT,
        true,
        'Where the footage itself moves (arms, heads, guitars), this share of its particles keeps streaming off along the motion. Size, opacity and colour follow "Particle life".',
      ),
      numberParam(
        'sprayLength',
        'Spray distance',
        0,
        2,
        0.05,
        'u',
        SPRAY_DEFAULT_LENGTH,
        true,
        'How far a sprayed particle travels before it is gone.',
      ),
      numberParam(
        'spraySens',
        'Sensitivity',
        0,
        100,
        1,
        '%',
        SPRAY_DEFAULT_SENSITIVITY,
        true,
        'Higher = slower movements already spray; lower = only fast movements do.',
      ),
      numberParam(
        'sprayLife',
        'Spray life',
        SPRAY_SHORTEST_LIFE,
        3,
        0.05,
        's',
        SPRAY_DEFAULT_LIFE,
        false,
        'Seconds from leaving the body to fading out.',
      ),
    ],
  },
  {
    title: 'Subject & background',
    params: [
      numberParam(
        'subjectHold',
        'Subject holds',
        0,
        100,
        1,
        '%',
        0,
        true,
        'The person (front layer of photos, nearest part of videos) grips harder and wanders less, so faces stay readable while the picture moves.',
      ),
      numberParam(
        'bgDissolve',
        'Background dissolve',
        0,
        100,
        1,
        '%',
        0,
        true,
        'This share of the background keeps lifting off as floating dust and re-forming. Size, opacity and colour follow "Particle life".',
      ),
      numberParam(
        'bgDrift',
        'Dust drift',
        0,
        2,
        0.05,
        'u',
        0.5,
        true,
        'How far background dust floats before it fades.',
      ),
    ],
  },
  {
    title: 'Physics · falling off',
    params: [
      numberParam(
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
      numberParam('gripVar', 'Grip variance', 0, 100, 1, '%', 55),
      numberParam(
        'tearMax',
        'Max tear share',
        0,
        100,
        1,
        '%',
        30,
        true,
        'At most this share of the picture can tear off, scattered across it; the rest stays a solid surface however fast it moves.',
      ),
      numberParam(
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
      numberParam('airRes', 'Air resistance', 0, 10, 0.05, '', 1.6),
      numberParam(
        'gravity',
        'Gravity',
        -5,
        5,
        0.05,
        '',
        0,
        true,
        'Pull on particles that tore off: negative makes them fall, positive makes them float up.',
      ),
      numberParam('life', 'Life', 0.3, 4, 0.05, 's', 1.4),
      numberParam('lifeVar', 'Life random', 0, 100, 1, '%', 40),
      numberParam('reform', 'Re-form time', 0.1, 2, 0.05, 's', 0.5),
      numberParam(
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
      numberParam(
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
  },
  {
    title: PARTICLE_LIFE_GROUP,
    params: [],
  },
  {
    title: 'Wind',
    params: [
      numberParam(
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
      selectParam('windMode', 'Wind field', { directional: 'Directional', vortex: 'Vortex (twist)' }, 'directional'),
      numberParam('windDir', 'Direction', -180, 180, 1, '°', -90, false, '0° = toward the camera, −90° = to the left.'),
      numberParam('windElev', 'Elevation', -90, 90, 1, '°', 0),
    ],
  },
  {
    title: 'Turbulence field',
    params: [
      numberParam('turb', 'Affect position', 0, 3, 0.05, '', 0.8, true),
      numberParam('nscale', 'Scale', 0.2, 4, 0.05, '', 0.7),
      numberParam('oct', 'Complexity', 1, 4, 1, 'oct', 2),
      numberParam('evo', 'Evolution speed', 0, 2, 0.05, '', 0.35),
    ],
  },
  {
    title: 'Camera float',
    params: [
      numberParam(
        'float',
        'Float',
        0,
        200,
        1,
        '%',
        60,
        true,
        'The camera never stops: a slow, organic drift around the subject (sideways sway, height, distance, roll) that shows the depth. 0% = the locked moves.',
      ),
      numberParam(
        'floatSpeed',
        'Float speed',
        0.25,
        3,
        0.05,
        '×',
        1,
        false,
        'How quickly the camera drifts. 1× breathes about once every 10 seconds.',
      ),
    ],
  },
  {
    title: 'Living particles',
    params: [
      numberParam(
        'breathe',
        'Breathe',
        0,
        200,
        1,
        '%',
        50,
        true,
        'The image is never frozen: every particle drifts slowly with its neighbours, so surfaces swell and sway like they breathe. Faces move about half as much as the background.',
      ),
      numberParam(
        'twinkle',
        'Twinkle',
        0,
        100,
        1,
        '%',
        25,
        true,
        'A quarter of the particles now and then catch the light. Keep it low for Instagram: flicker compresses badly.',
      ),
    ],
  },
];
export const LOOK_GROUPS: ParamGroup[] = [
  {
    title: 'Motion blur · depth of field',
    params: [
      numberParam('shutter', 'Shutter angle', 0, 720, 5, '°', 180),
      numberParam('dof', 'Depth of field', 0, 3, 0.05, '', 1, true),
      numberParam('focus', 'Focus offset', -1.5, 1.5, 0.05, '', 0, true),
      numberParam('fog', 'Depth fade', 0, 1, 0.05, '', 0.35),
    ],
  },
  {
    title: 'Lens',
    params: [
      numberParam(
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
      numberParam(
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
    ],
  },
  {
    title: 'Glints',
    params: [
      numberParam(
        'glint',
        'Glint strength',
        0,
        3,
        0.05,
        '×',
        0,
        true,
        'Particles catch a light like wet snow or glitter: each one is a tiny facet, so only a few flash at a time and they shimmer as the camera moves.',
      ),
      numberParam('glintSharp', 'Glint rarity', 10, 400, 5, '', 120, false, 'Higher = fewer, tighter sparkles.'),
      numberParam(
        'glintAz',
        'Light direction',
        -180,
        180,
        1,
        '°',
        -40,
        true,
        'Where the glint light comes from, around the picture.',
      ),
      numberParam(
        'glintEl',
        'Light height',
        -80,
        80,
        1,
        '°',
        35,
        true,
        'Light from above (positive) or below (negative).',
      ),
      colorParam('glintColor', 'Glint colour', '#ffd9a8'),
    ],
  },
  {
    title: 'Film grade',
    params: [
      numberParam(
        'palette',
        'Palette',
        0,
        100,
        1,
        '%',
        DEFAULT_PALETTE,
        true,
        'Pulls every clip into one palette: hues near the accent keep their colour, the rest fall toward black and white.',
      ),
      numberParam(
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
  },
  {
    title: 'Color Vibrance',
    params: [
      numberParam('vib', 'Vibrance', -100, 100, 1, '', 30),
      colorParam('cvcol', 'Colorize', '#ff2a3d'),
      numberParam('cvblend', 'Blend (all looks)', 0, 100, 1, '%', 0, true),
      numberParam('exposure', 'Exposure', -2, 2, 0.05, 'EV', 0, true),
      numberParam('bloom', 'Glow', 0, 2, 0.05, '', 1),
    ],
  },
  {
    title: 'Colour by speed',
    params: [
      colorParam('spdcol', 'Speed colour', '#ff2a3d'),
      numberParam('spdamt', 'Amount', 0, 100, 1, '%', 0),
      numberParam('spdlo', 'Starts at', 0, 4, 0.05, 'u/s', 0.4),
      numberParam('spdhi', 'Full at', 0.2, 10, 0.05, 'u/s', 3),
      numberParam(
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
  },
  {
    title: 'Easing · state changes',
    params: [
      numberParam('ease', 'Change length', 0, 16, 1, 'beats', 4),
      numberParam('infl', 'Ease influence', 0, 100, 1, '%', 66),
    ],
  },
  {
    title: 'Music',
    params: [
      numberParam(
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
      numberParam(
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
      numberParam(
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
  },
];
export const RATE_SOURCE_LABELS: Record<RateSource, string> = {
  manual: 'Manual',
  layer: 'Layer speed',
  camera: 'Camera speed',
  path: 'Its own movement',
};
export const EMITTER_GROUPS: ParamGroup[] = [
  {
    title: 'Emission',
    params: [
      selectParam(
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
      selectParam(
        'mode',
        'Emission',
        { continuous: 'Continuous (particles/sec)', explode: 'Explode (one burst)' },
        'continuous',
      ),
      numberParam('rate', 'Particles / second', 0, 60000, 10, '', 3000, true),
      numberParam('burst', 'Burst particles', 1000, EMITTER_POOL_MAX, 1000, '', 40000),
      numberParam('burstAt', 'Burst at bar', -1, 100, 0.25, 'bar', 22),
    ],
  },
  {
    title: 'Rate source',
    params: [
      selectParam(
        'rateSource',
        'Rate follows',
        RATE_SOURCE_LABELS,
        'path',
        'Manual: always the particles/s you set (keyframe it to change it). The others scale it by a speed, like holding on to a moving car: nothing below "Starts at", the full rate from "Full rate at". Its own movement: how fast a shape moves along its keyframed position (layer emitters: the layer). Camera: orbits, dolly, crane, float.',
      ),
      numberParam(
        'rateStartMph',
        'Starts at',
        0,
        200,
        1,
        'mph',
        EMITTER_FOLLOW.startMph,
        false,
        'Below this speed nothing is emitted. Explode bursts the first time the speed reaches it. The HUD shows the layer speed live.',
      ),
      numberParam(
        'rateFullMph',
        'Full rate at',
        0,
        300,
        1,
        'mph',
        EMITTER_FOLLOW.fullMph,
        false,
        'From this speed up the emitter gives its full particles/s; between the two it ramps in smoothly. At or below "Starts at" it is a hard switch.',
      ),
    ],
  },
  {
    title: 'Position & shape',
    params: [
      numberParam(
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
      numberParam(
        'posY',
        'Position Y',
        -4,
        4,
        0.01,
        '',
        0,
        true,
        'Down / up. Easier: drag the emitter’s handle in the viewer.',
      ),
      numberParam(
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
      numberParam('sizeX', 'Shape width', 0, 8, 0.05, '', 1),
      numberParam('sizeY', 'Shape height', 0, 8, 0.05, '', 1),
      numberParam('sizeZ', 'Shape depth', 0, 8, 0.05, '', 1),
    ],
  },
  {
    title: 'Direction & speed',
    params: [
      selectParam(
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
      numberParam('dirX', 'Direction pitch', -90, 90, 1, '°', 90),
      numberParam('dirY', 'Direction heading', -180, 180, 1, '°', 0),
      numberParam(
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
      numberParam('vel', 'Speed', 0, 12, 0.05, 'u/s', 1.2, true, 'How fast particles leave (1 u/s = 20 mph).'),
      numberParam('velVar', 'Speed random', 0, 100, 1, '%', 50),
      numberParam(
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
  },
  {
    title: 'Particle',
    params: [
      numberParam('life', 'Life', 0.2, 8, 0.05, 's', 2.5),
      numberParam('lifeVar', 'Life random', 0, 100, 1, '%', 40),
      numberParam('psize', 'Size', 0.2, 8, 0.05, '', 1.5),
      numberParam('psizeVar', 'Size random', 0, 100, 1, '%', 50),
      numberParam('opacity', 'Opacity', 0, 100, 1, '%', 80, true),
      selectParam(
        'opLife',
        'Opacity over life',
        { fade: 'Fade out', inout: 'Fade in & out', constant: 'Constant' },
        'inout',
      ),
      numberParam('glow', 'Brightness', 0, 4, 0.05, '', 1, true),
    ],
  },
  {
    title: 'Size over life',
    params: [],
  },
  {
    title: 'Colour over life',
    params: [
      selectParam(
        'colorMode',
        'Colour',
        {
          single: 'Single colour',
          gradient: 'Over life',
          layer: 'From layer',
          layerRamp: 'From layer → over life',
        },
        'gradient',
        'From layer → over life: particles are born with the picture’s colour, which takes the place of the first stop.',
      ),
      colorParam('color', 'Colour', '#ffffff'),
    ],
  },
  {
    title: 'Physics',
    params: [
      numberParam(
        'gravity',
        'Gravity',
        -5,
        5,
        0.05,
        '',
        0,
        false,
        'Negative pulls particles down (sparks), positive makes them rise (embers).',
      ),
      numberParam(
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
      numberParam('windAffect', 'Wind affect', 0, 200, 1, '%', 100, false, 'How much the scene wind carries them.'),
      numberParam('turb', 'Turbulence', 0, 3, 0.05, '', 0.6, false, 'Swirling, smoke-like wander.'),
      numberParam('nscale', 'Turbulence scale', 0.2, 4, 0.05, '', 0.8, false, 'Larger = finer, busier swirls.'),
    ],
  },
];
const ALL_SCENE_PARAMS: ParamSpec[] = [
  ...MOTION_PARAMS,
  ...SCENE_GROUPS.flatMap(group => group.params),
  ...LOOK_GROUPS.flatMap(group => group.params),
];
const ALL_EMITTER_PARAMS: ParamSpec[] = EMITTER_GROUPS.flatMap(group => group.params);
export const paramSpec = (path: string): ParamSpec | undefined => {
  if (path.startsWith('em:')) {
    const k = path.split('.').slice(1).join('.');
    return ALL_EMITTER_PARAMS.find(p => p.key === k);
  }
  return ALL_SCENE_PARAMS.find(p => p.key === path);
};
const defaultsOf = (specs: ParamSpec[]) => {
  const o: Record<string, ParamValue> = {};
  for (const p of specs) o[p.key] = p.def;
  return o;
};
export const sceneDefaults = (v: Variant): Scene => {
  const o = defaultsOf(ALL_SCENE_PARAMS) as Scene;
  o.cvcol = VARIANTS[v].hex;
  o.spdcol = VARIANTS[v].hex;
  if (v === 'experts') {
    o.windMode = 'vortex';
  }
  return o;
};

export type EmitterPreset = 'sparks' | 'dust' | 'embers' | 'ring' | 'logo' | 'shed' | 'flyoff';
type EmitterDraft = Omit<Emitter, 'id' | 'enabled' | 'start' | 'end'> & Partial<Emitter>;
const followFor = (type: EmitterType | undefined): RateSource =>
  type === 'layer' || type === 'logo' ? 'layer' : 'path';
const em = (name: string, o: Partial<Emitter>): EmitterDraft =>
  Object.assign(
    defaultsOf(ALL_EMITTER_PARAMS) as unknown as EmitterDraft,
    {
      name,
      sizeCurve: DEFAULT_SIZE_CURVE,
      colorStops: defaultColorStops(DEFAULT_ACCENT),
      rateSource: followFor(o.type),
    },
    o,
  );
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
      opLife: 'fade',
      colorMode: 'gradient',
      colorStops: defaultColorStops(VARIANTS[v].hex),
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
      sizeCurve: CONSTANT_SIZE_CURVE,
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
      opLife: 'inout',
      colorMode: 'gradient',
      colorStops: [
        { at: 0, color: '#ffd9a0' },
        { at: 1, color: VARIANTS[v].hex },
      ],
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
      opLife: 'fade',
      colorMode: 'gradient',
      colorStops: defaultColorStops(VARIANTS[v].hex),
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
      opLife: 'inout',
      colorMode: 'gradient',
      colorStops: defaultColorStops(VARIANTS[v].hex),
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
      rateStartMph: 70,
      rateFullMph: 80,
      dir: 'motion',
      spread: 15,
      vel: 1.6,
      velVar: 60,
      inherit: 60,
      life: 1.6,
      lifeVar: 45,
      psize: 1.1,
      opLife: 'fade',
      colorMode: 'layerRamp',
      colorStops: [
        { at: 0, color: '#ffffff' },
        { at: 0.25, color: '#ffffff' },
        { at: 1, color: VARIANTS[v].hex },
      ],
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

type V2Speed = 'still' | 'cruise' | 'fast' | 'overdrive' | 'accel' | 'brake';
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
  trans: { kind: r[1], beats: TRANS_LEN[r[1]], lead: TRANS_LEAD[r[1]], debris: null, accent: false },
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
  return keys.filter((k, i) => i === 0 || i === keys.length - 1 || !(keys[i - 1].v === k.v && keys[i + 1].v === k.v));
}
function projectFromRows(variant: Variant, rows: Row[], sceneOverride: Partial<Scene> | null = null): Project {
  const clips = SECTIONS.map(([a, b], k) => mkClip(a, b, rows[k]));
  const anim: Anim = { wind: windKeysFromRows(rows) };
  const scene: Scene = Object.assign(sceneDefaults(variant), sceneOverride || {});
  const build = SECTIONS.find(
    (s, k) => s[3] === 'build' && SECTIONS[k + 1]?.[3] === 'drop' && !SECTIONS.slice(k + 2).some(x => x[3] === 'build'),
  );
  if (build) anim['motion.rotY'] = [mkKey(build[0], 0, 0.85, 0.05), mkKey(build[1], -720, 0.1, 0.7)];
  const emitters: Emitter[] = [];
  const firstDrop = dropStarts()[0];
  if (firstDrop !== undefined)
    emitters.push({
      ...EMITTER_PRESETS.sparks(variant),
      rateSource: 'manual',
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
      rateSource: 'manual',
      id: uid('e'),
      enabled: true,
      start: SECTIONS[breakdown][0],
      end: SECTIONS[last][1],
    });
  }
  return {
    version: 3,
    variant,
    clips,
    anim,
    scene,
    emitters,
    fallOff: defaultFallOff(VARIANTS[variant].hex),
    snap: 'beat',
    format: { ...PHONE_FORMAT },
  };
}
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
export const defaultProject = (v: Variant) =>
  projectFromRows(v, SONG.id === WYHI_SONG.id && SECTIONS.length === ROWS[v].length ? ROWS[v] : rowsForSong(v));

export const evenSize = (n: number) => clamp(Math.round(n / 2) * 2, FORMAT_MIN, FORMAT_MAX);
export const formatPreset = (f: Format) =>
  Object.entries(FORMAT_PRESETS).find(([, p]) => p.w === f.w && p.h === f.h)?.[0] ?? null;
export function ratioLabel(f: Format) {
  const key = formatPreset(f);
  if (key) return FORMAT_PRESETS[key].ratio;
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  const g = gcd(f.w, f.h);
  return f.w / g <= 64 ? `${f.w / g}:${f.h / g}` : (f.w / f.h).toFixed(2) + ':1';
}

type Loose = Record<string, unknown>;
const isObj = (x: unknown): x is Loose => typeof x === 'object' && x !== null;
const isParamValue = (x: unknown): x is ParamValue =>
  typeof x === 'number' || typeof x === 'string' || typeof x === 'boolean';
const fin = (x: unknown) => Number.isFinite(Number(x));
const oneOf = <K extends string>(x: unknown, table: Record<K, unknown>, fallback: K): K =>
  typeof x === 'string' && Object.hasOwn(table, x) ? (x as K) : fallback;
const str = (x: unknown, fallback: string) => (typeof x === 'string' && x ? x : fallback);
const LEGACY_TRIGGER_SOURCE = { always: 'manual', speed: 'layer', camera: 'camera' } as const satisfies Record<
  string,
  RateSource
>;
const legacyNumber = (x: unknown, fallback: number) => (typeof x === 'number' && Number.isFinite(x) ? x : fallback);
type RateFields = Pick<Emitter, 'rateSource' | 'rateStartMph' | 'rateFullMph'>;
const readRateSource = (e: Loose): Partial<RateFields> => {
  if (typeof e.rateSource === 'string' && Object.hasOwn(RATE_SOURCE_LABELS, e.rateSource)) return {};
  const startMph = legacyNumber(e.trigMph, EMITTER_LEGACY_TRIGGER.mph);
  return {
    rateSource: LEGACY_TRIGGER_SOURCE[oneOf(e.trigger, LEGACY_TRIGGER_SOURCE, 'always')],
    rateStartMph: startMph,
    rateFullMph: startMph + legacyNumber(e.trigRamp, EMITTER_LEGACY_TRIGGER.rampMph),
  };
};
const readFormat = (f: unknown): Format =>
  isObj(f) && fin(f.w) && fin(f.h) ? { w: evenSize(Number(f.w)), h: evenSize(Number(f.h)) } : { ...PHONE_FORMAT };
const readVideoTrim = (t: unknown): VideoTrim | null =>
  isObj(t) && fin(t.start) && fin(t.end) && (Number(t.start) > 0 || Number(t.end) > 0)
    ? { start: Math.max(0, Number(t.start)), end: Math.max(0, Number(t.end)) }
    : null;

const V2_DIRS: Record<string, { dir: number; mode: Scene['windMode'] }> = {
  back: { dir: 180, mode: 'directional' },
  left: { dir: -90, mode: 'directional' },
  right: { dir: 90, mode: 'directional' },
  up: { dir: 0, mode: 'directional' },
  vortex: { dir: 0, mode: 'vortex' },
};
export function fromV2(e: unknown): Project | null {
  if (!isObj(e) || !Array.isArray(e.rows) || e.rows.length !== 14) return null;
  const v = oneOf(e.variant, VARIANTS, 'wyhi');
  const fx = isObj(e.fx) ? e.fx : {};
  const sc: Partial<Scene> = {};
  for (const k of [
    'vib',
    'cvcol',
    'cvblend',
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
    sc.windDir = wind.dir;
    sc.windMode = wind.mode;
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

export function sanitize(p: unknown, mediaIds: string[] = []): Project | null {
  if (!isObj(p) || p.version !== 3 || !Array.isArray(p.clips) || !p.clips.length) return null;
  const v = oneOf(p.variant, VARIANTS, 'wyhi');
  const def = sceneDefaults(v);
  const okSubj = (id: unknown): id is string => typeof id === 'string' && (id in ELEMENTS || mediaIds.includes(id));
  const clips = (p.clips as unknown[])
    .filter(isObj)
    .filter(c => fin(c.start) && fin(c.end) && Number(c.end) > Number(c.start))
    .map((c): Clip => {
      const tr = isObj(c.trans) ? c.trans : null;
      const videoTrim = readVideoTrim(c.videoTrim);
      return {
        ...(videoTrim ? { videoTrim } : {}),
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
          accent: tr?.accent === true,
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
            ...(fin(x.speedIn) && Number(x.speedIn) !== 0 ? { speedIn: Number(x.speedIn) } : {}),
            ...(fin(x.speedOut) && Number(x.speedOut) !== 0 ? { speedOut: Number(x.speedOut) } : {}),
            ...(x.broken === true ? { broken: true } : {}),
          }))
          .sort((a, b) => a.t - b.t);
    }
  const emitters = (Array.isArray(p.emitters) ? (p.emitters as unknown[]) : []).filter(isObj).map((e): Emitter => {
    const d = em(str(e.name, 'Emitter'), {});
    const fields = d as unknown as Record<string, ParamValue>;
    for (const k in fields) {
      const val = e[k];
      if (isParamValue(val) && typeof val === typeof fields[k]) fields[k] = val;
    }
    return {
      ...d,
      ...readRateSource(e),
      sizeCurve: readSizeCurve(e),
      colorStops: readColorStops(e, VARIANTS[v].hex),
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
    fallOff: readFallOff(p.fallOff, VARIANTS[v].hex),
    snap: p.snap === 'bar' || p.snap === 'off' ? p.snap : 'beat',
    format: readFormat(p.format),
  };
}
