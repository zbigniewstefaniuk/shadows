import type { ClipSlot, Move } from '../ray-tracer/film/types.ts';
import type { ParamId, WorldId } from '../ray-tracer/film/worlds.ts';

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
  | 'slide'
  | 'beam'
  | 'gust'
  | 'tornado'
  | 'co2'
  | 'rack'
  | 'filmburn'
  | 'push'
  | 'smoke'
  | 'ink'
  | 'crumble'
  | 'whirl';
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
export type CameraMode = 'moves' | 'targets';
export type TargetLayout = 'stack' | 'row' | 'helix' | 'scatter';
export interface ClipPlace {
  x: number;
  y: number;
  z: number;
  turn: number;
}
export interface PictureTarget {
  x: number;
  y: number;
  zoom: number;
  angle: number;
}
export type LookKind = 'mono' | 'colour' | 'warm' | 'cool' | 'vibrance';
export type ParamValue = number | string | boolean;
export type Vec3 = [number, number, number];
export type Rgb = readonly [number, number, number];

export interface Key {
  id: string;
  t: number;
  v: number;
  interp: Interp;
  o: number;
  i: number;
  speedIn?: number;
  speedOut?: number;
  broken?: boolean;
}
export type KeyShape = Omit<Key, 'id' | 't'>;
export type Anim = Record<string, Key[]>;

export interface Transition {
  kind: TransKind;
  beats: number;
  lead: number;
  debris: number | null;
  accent: boolean;
}
export interface VideoTrim {
  start: number;
  end: number;
}
export interface TextElement {
  kind: 'text';
  text: string;
  hot: string;
}
export interface LogoElement {
  kind: 'logo';
  logo: string;
}
export interface LogoPhotoElement {
  kind: 'logoPhoto';
  logo: string;
  photo: string;
}
export interface EmptyElement {
  kind: 'empty';
}
export type ClipElement = TextElement | LogoElement | LogoPhotoElement | EmptyElement;
export type ElementKind = ClipElement['kind'];
export interface ScenePicture {
  media: string;
  start: number;
  speed: number;
}
export interface RayScene {
  world: WorldId;
  moves: Partial<Record<ParamId, Move>>;
  pictures: Partial<Record<ClipSlot, ScenePicture>>;
  words: string;
  person?: string;
}
export interface Clip {
  id: string;
  start: number;
  end: number;
  subject: string;
  camera: CameraMove;
  look: LookKind;
  trans: Transition;
  videoTrim?: VideoTrim;
  videoLead?: number;
  ownValues?: Record<string, number>;
  wholePicture?: boolean;
  place?: ClipPlace;
  targets?: PictureTarget[];
  rayScene?: RayScene;
  formerScenes?: Partial<Record<WorldId, RayScene>>;
}

export type LayerVisibility = 'shown' | 'hidden';
export interface Layer {
  id: string;
  name: string;
  visibility: LayerVisibility;
  clips: Clip[];
}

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
  push: number;
  pushSwirl: number;
  pushFade: number;
  spray: number;
  sprayLength: number;
  spraySens: number;
  sprayLife: number;
  subjectHold: number;
  bgDissolve: number;
  bgDrift: number;
  glint: number;
  glintSharp: number;
  glintAz: number;
  glintEl: number;
  glintColor: string;
  float: number;
  floatSpeed: number;
  breathe: number;
  twinkle: number;
  opacity: number;
  solid: number;
  faceCam: boolean;
  camMode: CameraMode;
  targetLayout: TargetLayout;
  targetSpacing: number;
  flyBeats: number;
  flyPull: number;
  flyBank: number;
  grip: number;
  gripVar: number;
  tearMax: number;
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
  sceneCold: string;
  sceneColdDeep: string;
  sceneHot: string;
  sceneHotDeep: string;
  scenePerson: string;
  sceneGrain: number;
  sceneGlow: number;
  sceneVignette: number;
  cvblend: number;
  exposure: number;
  bloom: number;
  spdcol: string;
  spdamt: number;
  spdlo: number;
  spdhi: number;
  ease: number;
  infl: number;
  pulse: number;
  fadeStart: number;
  fadeLen: number;
  flow: number;
  spark: number;
  bloomSpread: number;
  ca: number;
  feather: number;
  fill: number;
  palette: number;
  split: number;
}

export type EmitterType = 'point' | 'box' | 'sphere' | 'disc' | 'layer' | 'picture';
export type PicturePart = 'all' | 'subject' | 'background' | 'outline';
export type ParticleLook = 'soft' | 'glow' | 'ring' | 'star' | 'cloud' | 'shard';
type ParticleBlend = 'light' | 'solid';
export type FloorKind = 'none' | 'bounce' | 'stick';
export type ChildMode = 'none' | 'along' | 'death';
type EmitMode = 'continuous' | 'explode';
export type RateSource = 'manual' | 'layer' | 'camera' | 'path';
export interface ColorStop {
  at: number;
  color: string;
}
export interface Emitter {
  id: string;
  name: string;
  enabled: boolean;
  start: number;
  end: number;
  type: EmitterType;
  subject: string;
  part: PicturePart;
  mode: EmitMode;
  rate: number;
  burst: number;
  burstAt: number;
  burstEvery: number;
  prewarm: boolean;
  posX: number;
  posY: number;
  posZ: number;
  sizeX: number;
  sizeY: number;
  sizeZ: number;
  hollow: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  rateSource: RateSource;
  rateRest: number;
  rateStartMph: number;
  rateFullMph: number;
  beatPulse: number;
  beatEvery: number;
  dir: 'outwards' | 'uniform' | 'directional' | 'disc' | 'motion' | 'trail';
  dirX: number;
  dirY: number;
  spread: number;
  vel: number;
  velVar: number;
  inherit: number;
  life: number;
  lifeVar: number;
  look: ParticleLook;
  blend: ParticleBlend;
  inFront: boolean;
  tumble: number;
  flicker: number;
  seed: number;
  psize: number;
  psizeVar: number;
  sizeCurve: number[];
  opacity: number;
  opacityCurve: number[];
  colorMode: 'single' | 'gradient' | 'layer' | 'layerRamp' | 'random' | 'layerRandom';
  colorVar: number;
  color: string;
  colorStops: ColorStop[];
  glow: number;
  gravity: number;
  airRes: number;
  windAffect: number;
  turb: number;
  nscale: number;
  floor: FloorKind;
  floorY: number;
  bounce: number;
  pull: number;
  spin: number;
  reach: number;
  strands: number;
  strandWidth: number;
  stray: number;
  tiltVar: number;
  fieldX: number;
  fieldY: number;
  fieldZ: number;
  trail: number;
  taper: number;
  childMode: ChildMode;
  childCount: number;
  childLife: number;
  childSpeed: number;
  childInherit: number;
  childSize: number;
  childColor: 'parent' | 'own';
  childStops: ColorStop[];
}

export interface Format {
  w: number;
  h: number;
}

export type FallOffColorMode = 'picture' | 'pictureToStops' | 'stops';
export interface FallOff {
  sizeCurve: number[];
  opacityCurve: number[];
  colorMode: FallOffColorMode;
  colorStops: ColorStop[];
  colorShare: number;
}

export interface ProjectAccent {
  hex: string;
  rgb: Rgb;
}
export interface ProjectMeta {
  id: string;
  name: string;
  songId: string;
  accent: ProjectAccent;
}
export interface Project {
  version: 3;
  meta: ProjectMeta;
  clips: Clip[];
  layers: Layer[];
  anim: Anim;
  scene: Scene;
  emitters: Emitter[];
  fallOff: FallOff;
  snap: SnapMode;
  format: Format;
}

interface SpecBase {
  key: string;
  label: string;
  help?: string;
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
export interface FigureSpec extends SpecBase {
  type: 'figure';
  def: string;
}
export type ParamSpec = NumSpec | SelectSpec | ColorSpec | BoolSpec | FigureSpec;
export interface ParamGroup {
  readonly title: string;
  readonly params: ParamSpec[];
}

export interface MediaItem {
  id: string;
  type: 'photo' | 'video';
  label: string;
  src: string;
  depth?: string;
  fx?: number;
  fy?: number;
  duration?: number;
  rgbd?: boolean;
  figure?: string;
  figureName?: string;
  fine?: string[];
  replaces?: string[];
}
export type JobState = 'queued' | 'running' | 'ready' | 'error';
export type Jobs = Record<string, JobState>;

export type Selection =
  | { kind: 'clip'; id: string | null }
  | { kind: 'emitter'; id: string }
  | { kind: 'key'; ids: string[]; path: string | null };
export interface FormatPreset {
  label: string;
  ratio: string;
  w: number;
  h: number;
  quick?: boolean;
}
