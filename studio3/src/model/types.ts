/* The studio3 data model: the saved project (clips, keyframes, scene, emitters) and the parameter specs that
   drive the inspector. Times in the project are in BARS; the engine works in seconds (see song.js). */

export type Variant = 'wyhi' | 'experts';
export type Interp = 'ease' | 'linear' | 'hold';
export type SnapMode = 'beat' | 'bar' | 'off';
export type TransKind =
  | 'none'
  | 'gather'
  | 'dissolve'
  | 'vortex'
  | 'stream'
  | 'supernova'
  | 'focus'
  | 'light'
  | 'ripple'
  | 'slide';
export type CameraMove =
  | 'drift'
  | 'push'
  | 'orbit-right'
  | 'orbit-left'
  | 'crane-down'
  | 'crane-up'
  | 'bullet-time'
  | 'swing-out'
  | 'pull-out'
  | 'float'
  | 'fly-in'
  | 'reveal';
export type LookKind = 'mono' | 'colour' | 'warm' | 'cool' | 'vibrance';
/** any parameter value: numbers, select options and colours (strings), toggles */
export type ParamValue = number | string | boolean;

/** one keyframe. `o` / `i` are the After Effects-style outgoing / incoming influences (0..1). */
export interface Key {
  id: string;
  t: number;
  v: number;
  interp: Interp;
  o: number;
  i: number;
}
/** keyframe tracks by parameter path: scene keys ('wind', 'motion.rotY') or emitter keys ('em:<id>.rate') */
export type Anim = Record<string, Key[]>;

export interface Transition {
  kind: TransKind;
  beats: number;
  lead: number;
  /** % of particles flying as debris; null = the scene default */
  debris: number | null;
}
export interface Clip {
  id: string;
  start: number;
  end: number;
  /** an element ('nebula', 'logo', …) or a media id */
  subject: string;
  camera: CameraMove;
  look: LookKind;
  trans: Transition;
}

/** scene parameters: the named ones below plus any parameter a spec adds later */
export interface Scene {
  [key: string]: ParamValue;
  'motion.rotY': number;
  'motion.rotX': number;
  'motion.rotZ': number;
  'motion.posX': number;
  'motion.posY': number;
  'motion.posZ': number;
  'motion.scale': number;
  size: number;
  sizeVar: number;
  depth: number;
  thick: number;
  /** motion push (video clips baked with tools/make_flow.py): strength ×, swirl ×, fade 0..1 */
  push: number;
  pushSwirl: number;
  pushFade: number;
  opacity: number;
  /** depth compositing strength, %: the subject hides what is behind it */
  solid: number;
  faceCam: boolean;
  grip: number;
  gripVar: number;
  inherit: number;
  airRes: number;
  gravity: number;
  life: number;
  lifeVar: number;
  reform: number;
  debris: number;
  wind: number;
  windMode: 'directional' | 'vortex';
  windDir: number;
  windElev: number;
  turb: number;
  nscale: number;
  oct: number;
  evo: number;
  shutter: number;
  dof: number;
  focus: number;
  fog: number;
  vib: number;
  cvcol: string;
  cvblend: number;
  hot: number;
  exposure: number;
  bloom: number;
  stars: number;
  spdcol: string;
  spdamt: number;
  spdlo: number;
  spdhi: number;
  ease: number;
  infl: number;
  /** beat pulse, %: swell into each section, release on its downbeat, flash on the drops (model/pulse.ts) */
  pulse: number;
  /** song fade-out: from this bar number (as the ruler shows it, 1-based), over fadeLen bars (0 = none) */
  fadeStart: number;
  fadeLen: number;
  /** transition flow, % */
  flow: number;
  spark: number;
  bloomSpread: number;
  /** anamorphic streaks */
  ana: number;
  /** chromatic aberration */
  ca: number;
  bokeh: number;
  /** soft border of photos and videos, scene units */
  feather: number;
  /** camera moves on media clips scaled to cover the frame, % */
  fill: number;
  /** film grade: palette pull and split tone, % */
  palette: number;
  split: number;
}

export type EmitterType = 'point' | 'box' | 'sphere' | 'disc' | 'layer' | 'logo';
export type EmitMode = 'continuous' | 'explode';
/** how a life ramp moves from stop to stop */
export type LifeEase = 'linear' | 'smooth' | 'in' | 'out';
/** a Trapcode Particular-style emitter */
export interface Emitter {
  id: string;
  name: string;
  enabled: boolean;
  /** active range in bars */
  start: number;
  end: number;
  type: EmitterType;
  mode: EmitMode;
  rate: number;
  burst: number;
  burstAt: number;
  posX: number;
  posY: number;
  posZ: number;
  sizeX: number;
  sizeY: number;
  sizeZ: number;
  /** 'speed': emit only while the layer moves faster than trigMph (full rate at trigMph + trigRamp) */
  trigger: 'always' | 'speed';
  trigMph: number;
  trigRamp: number;
  /** motion / trail: along / against the way the layer is moving at the birth point */
  dir: 'outwards' | 'uniform' | 'directional' | 'disc' | 'motion' | 'trail';
  dirX: number;
  dirY: number;
  spread: number;
  vel: number;
  velVar: number;
  inherit: number;
  life: number;
  lifeVar: number;
  psize: number;
  psizeVar: number;
  sizeLife: 'constant' | 'grow' | 'shrink' | 'pulse' | 'ramp';
  /** size ramp (sizeLife 'ramp'): % of the size at birth / middle / death, middle position %, curve */
  sizeA: number;
  sizeM: number;
  sizeB: number;
  sizeMid: number;
  sizeEase: LifeEase;
  opacity: number;
  opLife: 'fade' | 'inout' | 'constant';
  /** colour over life: 'gradient' = ramp start → (middle) → end; 'layerRamp' = the layer's pixel colour → ramp */
  colorMode: 'single' | 'gradient' | 'layer' | 'layerRamp';
  /** ramp start (or the single colour) */
  color: string;
  /** ramp end */
  color2: string;
  /** ramp middle (used with colStops '3') */
  color3: string;
  colStops: '2' | '3';
  colMid: number;
  colEase: LifeEase;
  glow: number;
  gravity: number;
  airRes: number;
  windAffect: number;
  turb: number;
  nscale: number;
}

/** the output frame in pixels (the final / master render size; drafts and the preview scale it down) */
export interface Format {
  w: number;
  h: number;
}

export interface Project {
  version: 3;
  variant: Variant;
  clips: Clip[];
  anim: Anim;
  scene: Scene;
  emitters: Emitter[];
  snap: SnapMode;
  /** output frame: 1080×1920 (phone, the film's own) unless the edit chose another */
  format: Format;
}

/* ---------- parameter specs (the inspector is generated from these) ---------- */
interface SpecBase {
  key: string;
  label: string;
  help?: string;
  /** takes keyframes */
  anim?: boolean;
}
export interface NumSpec extends SpecBase {
  type: 'num';
  min: number;
  max: number;
  step: number;
  unit: string;
  def: number;
  anim: boolean;
}
export interface SelectSpec extends SpecBase {
  type: 'select';
  options: Record<string, string>;
  def: string;
}
export interface ColorSpec extends SpecBase {
  type: 'color';
  def: string;
}
export interface BoolSpec extends SpecBase {
  type: 'bool';
  def: boolean;
}
export type ParamSpec = NumSpec | SelectSpec | ColorSpec | BoolSpec;
export type ParamGroup = readonly [title: string, params: ParamSpec[]];

/* ---------- media library (served by tools/studio_server.py) ---------- */
export interface MediaItem {
  id: string;
  type: 'photo' | 'video';
  label: string;
  src: string;
  /** AI depth map (photos) */
  depth?: string;
  /** focus point, 0..1 */
  fx?: number;
  fy?: number;
  /** seconds (videos) */
  duration?: number;
  /** videos: an RGB-D clip with AI depth exists (reported by the server, not stored) */
  rgbd?: boolean;
}
export type JobState = 'queued' | 'running' | 'ready' | 'error';
export type Jobs = Record<string, JobState>;

/* ---------- editor ---------- */
export type Selection =
  | { kind: 'clip'; id: string | null }
  | { kind: 'emitter'; id: string }
  | { kind: 'key'; ids: string[]; path: string | null };
