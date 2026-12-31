import type { StateCreator } from 'zustand';
import type { ClipSpot, CopiedClip, Span } from '../model/arrange.ts';
import type { EmitterPreset } from '../model/emitter-presets.ts';
import type { EasePreset } from '../model/ease.ts';
import type { StandIns } from '../model/media-ids.ts';
import type { MediaKind, MediaOrder } from '../model/media-list.ts';
import type { PicturePlace } from '../model/picture-places.ts';
import type { ProjectOrder } from '../model/project-list.ts';
import type { SnapTarget } from '../model/snapping.ts';
import type {
  Clip,
  Emitter,
  FallOff,
  Interp,
  Key,
  KeyShape,
  LayerVisibility,
  ParamValue,
  Project,
  Selection,
  SnapMode,
  TransKind,
  Transition,
} from '../model/types.ts';
import type { ParamId, WorldId } from '../ray-tracer/film/worlds.ts';
import type { SaveStatus } from './persistence.ts';
import type { Place } from './view-memory.ts';

export type Quality = 1 | 2 | 4;
export type InspectorTab = 'selection' | 'physics' | 'look';
export type TimelineTool = 'select' | 'cut';
export type FoldableLane = 'graphLane' | 'airLane';
export type LaneFold = 'open' | 'folded';
export type Keying = 'manual' | 'auto';
export type Hearing = 'song' | 'both' | 'clip';
export type SceneSettingsShown = 'all' | 'changed';
export type LibraryTab = 'media' | 'elements' | 'emitters' | 'song';
export type FilmView = 'timeline' | 'storyboard';
export interface View {
  quality: Quality;
  inspector: InspectorTab;
  library: LibraryTab;
  mediaKind: MediaKind;
  mediaOrder: MediaOrder;
  picking: PicturePlace | null;
  tidying: boolean;
  filmView: FilmView;
  pxPerBar: number;
  snap: SnapMode;
  showLibrary: boolean;
  showInspector: boolean;
  tlh: number;
  projectOrder: ProjectOrder;
  tool: TimelineTool;
  keying: Keying;
  hearing: Hearing;
  sceneSettings: SceneSettingsShown;
  hud?: boolean;
  graphLane: LaneFold;
  airLane: LaneFold;
  help?: boolean;
  cinema?: boolean;
  loop?: { a: number; b: number } | null;
  safe?: boolean;
  snapGrid?: 'beat' | 'bar';
  sectionsOpen?: Record<string, boolean>;
}
export interface FoundKey {
  path: string;
  i: number;
  k: Key;
}
export interface ValueClipboard {
  v: number;
  o: number;
  i: number;
  interp: Interp;
  speedIn?: number;
  speedOut?: number;
  broken?: boolean;
  path: string;
}
export interface ClipboardKey {
  path: string;
  dt: number;
  shape: KeyShape;
}
export interface DragReadout {
  x: number;
  y: number;
  title: string;
  text: string;
  delta?: string;
  snappedTo?: SnapTarget;
}
export interface KeyDragBase {
  id: string;
  t: number;
  v: number;
}
export type ClipPatch = Partial<Omit<Clip, 'id' | 'trans'>> & { trans?: Partial<Transition> };
export type MotionPreset = 'spin-left' | 'spin-right' | 'whip' | 'swing' | 'tilt' | 'push' | 'reset';
export type PasteWhat = 'value' | 'ease' | 'both';

export type ImportState = { state: 'idle' } | { state: 'working'; fileName: string };

export interface EditorSlice {
  opening: number;
  project: Project | null;
  importing: ImportState;
  unreadable: Record<string, string>;
  status: string;
  error: string;
  save: SaveStatus;
  selection: Selection;
  focusParam: string;
  view: View;
  drag: DragReadout | null;

  setDrag: (d: DragReadout | null) => void;
  open: (project: Project, place: Place) => void;
  close: () => void;
  setImporting: (importing: ImportState) => void;
  setUnreadable: (subject: string, reason: string | null) => void;
  setStatus: (s: string) => void;
  setError: (e: string) => void;
  setView: (patch: Partial<View>) => void;
  select: (kind: 'clip' | 'emitter', id: string) => void;
  setFocusParam: (path: string) => void;
}

export interface HistorySlice {
  past: Project[];
  future: Project[];
  lastTag: string | null;
  lastTagAt: number;

  edit: (fn: (p: Project) => void, tag?: string | null) => void;
  undo: () => void;
  redo: () => void;
  followMedia: (standIns: StandIns) => void;
}

export interface ParamsSlice {
  valueAt: (path: string, tSec: number) => ParamValue;
  setParam: (path: string, value: ParamValue, tSec: number, tag?: string | null) => void;
  toggleKey: (path: string, tSec: number) => void;
  clearKeys: (path: string, tSec: number) => void;
  animateAcross: (path: string, span: Span) => void;
  forgetScene: (clipId: string, world: WorldId, params: readonly ParamId[]) => void;
  setOnlyHere: (clipId: string, key: string) => void;
  followProject: (path: string) => void;
  setFallOff: (patch: Partial<FallOff>, tag?: string | null) => void;
}

export interface KeyframesSlice {
  keyClipboard: ClipboardKey[] | null;
  valueClipboard: ValueClipboard | null;

  copyKeyValue: (id: string) => ValueClipboard | null;
  pasteKeyValue: (ids: string[], what?: PasteWhat) => void;
  selectKeys: (ids: string[], path?: string | null, additive?: boolean) => void;
  addKeyAt: (path: string, tSec: number, value?: number | null) => string | null;
  dragKeys: (base: KeyDragBase[], dBar: number, dVal: number, valPath: string | null, tag: string | null) => void;
  stretchKeys: (base: KeyDragBase[], anchor: number, factor: number, tag: string | null) => void;
  settleKeys: (ids: string[], tag: string | null) => void;
  setKeyFields: (id: string, patch: Partial<Omit<Key, 'id'>>, tag?: string | null) => void;
  setKeysFields: (ids: string[], patch: Partial<Omit<Key, 'id' | 't'>>, tag?: string | null) => void;
  setKeysEase: (ids: string[], preset: EasePreset | 'hold') => void;
  smoothKeys: (ids: string[]) => void;
  deleteKeys: (ids: string[]) => void;
  copyKeys: (ids: string[]) => number;
  cutKeys: (ids: string[]) => number;
  pasteKeys: (tSec: number, ontoPath?: string | null) => number;
  duplicateKeys: (ids: string[]) => number;
  selectAllKeys: (path?: string | null) => number;
  nudgeKeys: (ids: string[], dBar: number) => void;
  keyNav: (path: string, tSec: number, dir: number) => number | null;
}

export interface ClipsSlice {
  clipClipboard: CopiedClip | null;

  setClip: (id: string, patch: ClipPatch, tag?: string | null) => void;
  setTransKind: (id: string, kind: TransKind) => void;
  moveBoundary: (index: number, bar: number, keyIds: readonly string[], tag: string) => void;
  splitAt: (bar: number, clipId?: string) => void;
  moveClip: (id: string, gap: number) => void;
  swapClips: (firstId: string, secondId: string) => void;
  deleteClip: (id: string) => void;
  copyClip: (id: string) => void;
  cutClip: (id: string) => void;
  pasteClip: (tSec: number) => void;
  duplicateClip: (id: string) => void;
  insertPicture: (subject: string, spot: ClipSpot | null) => void;
  assignSubject: (id: string, subject: string) => void;
}

export interface LayersSlice {
  addOnLayer: (subject: string, layerId: string | null, span: Span) => void;
  moveLayerClip: (id: string, start: number, layerId: string | null) => void;
  trimLayerClip: (id: string, edge: 'start' | 'end', bar: number, tag: string) => void;
  liftClip: (id: string, start: number, layerId: string | null) => void;
  lowerClip: (id: string, start: number) => void;
  playInSong: (id: string, soundAt: number) => void;
  renameLayer: (id: string, name: string) => void;
  showLayer: (id: string, visibility: LayerVisibility) => void;
  reorderLayer: (id: string, steps: 1 | -1) => void;
  deleteLayer: (id: string) => void;
}

export interface EmittersSlice {
  addEmitter: (preset: EmitterPreset, tSec: number) => void;
  setEmitter: (id: string, patch: Partial<Emitter>, tag?: string | null) => void;
  moveEmitter: (id: string, start: number, tag: string) => void;
  restyleEmitter: (id: string, preset: EmitterPreset) => void;
  deleteEmitter: (id: string) => void;
  duplicateEmitter: (id: string) => void;
}

export interface MotionPresetsSlice {
  applyMotionPreset: (clipId: string, kind: MotionPreset) => void;
}

export interface StudioState
  extends
    EditorSlice,
    HistorySlice,
    ParamsSlice,
    KeyframesSlice,
    ClipsSlice,
    LayersSlice,
    EmittersSlice,
    MotionPresetsSlice {}

export type StudioSlice<Slice> = StateCreator<StudioState, [], [], Slice>;
