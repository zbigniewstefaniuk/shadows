/* Editor types and the shape of the studio store, one interface per slice. */
import type { StateCreator } from 'zustand';
import type { EmitterPreset } from '../model/project.ts';
import type { EasePreset } from '../model/ease.ts';
import type {
  Clip,
  Emitter,
  Interp,
  Jobs,
  Key,
  MediaItem,
  ParamValue,
  Project,
  Selection,
  SnapMode,
  TransKind,
  Transition,
  Variant,
} from '../model/types.ts';

/* ---------- editor types ---------- */
export type Quality = 1 | 2 | 4;
export type InspectorTab = 'selection' | 'physics' | 'look';
export type LibraryTab = 'media' | 'elements' | 'emitters' | 'song';
export interface View {
  /** preview particle count step (renders always use the full count) */
  quality: Quality;
  inspector: InspectorTab;
  library: LibraryTab;
  /** timeline zoom; 0 = fit */
  pxPerBar: number;
  snap: SnapMode;
  showLibrary: boolean;
  showInspector: boolean;
  /** timeline height, px */
  tlh?: number;
  /** timeline cut tool: clicking a clip splits it there */
  blade?: boolean;
  /** the viewer's physics overlay (air speed, fall-off, tearing); off by default */
  hud?: boolean;
  /** the timeline's expert lanes, collapsed to one line until opened */
  graphOpen?: boolean;
  airOpen?: boolean;
  /** the keyboard shortcut sheet */
  help?: boolean;
  /** cinema mode: the picture fills the window, every panel hidden */
  cinema?: boolean;
  /** play the span [a, b) in bars over and over (null: play through) */
  loop?: { a: number; b: number } | null;
  /** safe-zone guides over the picture */
  safe?: boolean;
  /** the snapping grid to go back to when the magnet is switched on again */
  snapGrid?: 'beat' | 'bar';
}
export interface FoundKey {
  path: string;
  i: number;
  k: Key;
}
/** one keyframe's value and ease, copied to paste onto others */
export interface ValueClipboard {
  v: number;
  o: number;
  i: number;
  interp: Interp;
  path: string;
}
export interface ClipboardKey {
  path: string;
  /** bars after the earliest copied key */
  dt: number;
  v: number;
  o: number;
  i: number;
  interp: Interp;
}
/** live readout while dragging something on the timeline */
export interface DragReadout {
  x: number;
  y: number;
  title: string;
  text: string;
  /** the change since the drag started, e.g. '+1.25 bars' */
  delta?: string;
}
/** a key position captured when a drag starts */
export interface KeyDragBase {
  id: string;
  t: number;
  v: number;
}
export type ClipPatch = Partial<Omit<Clip, 'id' | 'trans'>> & { trans?: Partial<Transition> };
export type MotionPreset = 'spin-left' | 'spin-right' | 'whip' | 'swing' | 'tilt' | 'push' | 'reset';
export type PasteWhat = 'value' | 'ease' | 'both';

/* ---------- slices ---------- */

/** editor chrome: status, view, media library, render jobs, selection */
export interface EditorSlice {
  /** null only until the media library and the saved project have loaded */
  project: Project | null;
  media: MediaItem[];
  jobs: Jobs;
  status: string;
  error: string;
  selection: Selection;
  /** the parameter whose curve the timeline shows */
  focusParam: string;
  view: View;
  drag: DragReadout | null;

  setDrag(d: DragReadout | null): void;
  init(project: Project, media: MediaItem[]): void;
  setStatus(s: string): void;
  setError(e: string): void;
  setView(patch: Partial<View>): void;
  setMedia(media: MediaItem[]): void;
  setJobs(jobs: Jobs): void;
  select(kind: 'clip' | 'emitter', id: string): void;
  setFocusParam(path: string): void;
}

/** undoable project edits */
export interface HistorySlice {
  past: Project[];
  future: Project[];
  lastTag: string | null;
  lastTagAt: number;

  edit(fn: (p: Project) => void, tag?: string | null): void;
  undo(): void;
  redo(): void;
  replace(p: Project, keepHistory?: boolean): void;
}

/** parameters (scene, emitter, clip) with keyframes */
export interface ParamsSlice {
  valueAt(path: string, tSec: number): ParamValue;
  setParam(path: string, value: ParamValue, tSec: number, tag?: string | null): void;
  toggleKey(path: string, tSec: number): void;
  clearKeys(path: string, tSec: number): void;
}

/** keyframes by id: selection, drag, ease, copy/paste */
export interface KeyframesSlice {
  keyClipboard: ClipboardKey[] | null;
  valueClipboard: ValueClipboard | null;

  copyKeyValue(id: string): ValueClipboard | null;
  pasteKeyValue(ids: string[], what?: PasteWhat): void;
  selectKeys(ids: string[], path?: string | null, additive?: boolean): void;
  addKeyAt(path: string, tSec: number, value?: number | null): string | null;
  dragKeys(
    base: KeyDragBase[],
    dBar: number,
    dVal: number,
    valPath: string | null,
    tag: string | null,
    snapMode?: SnapMode | null,
  ): void;
  /** time-stretch keys around `anchor` (bars): each key lands at anchor + (t − anchor) × factor */
  stretchKeys(base: KeyDragBase[], anchor: number, factor: number, tag: string | null): void;
  setKeyFields(id: string, patch: Partial<Omit<Key, 'id'>>, tag?: string | null): void;
  setKeysEase(ids: string[], preset: EasePreset | 'hold'): void;
  deleteKeys(ids: string[]): void;
  copyKeys(ids: string[]): number;
  pasteKeys(tSec: number): number;
  nudgeKeys(ids: string[], dBar: number): void;
  keyNav(path: string, tSec: number, dir: number): number | null;
}

export interface ClipsSlice {
  setClip(id: string, patch: ClipPatch, tag?: string | null): void;
  setTransKind(id: string, kind: TransKind): void;
  moveBoundary(index: number, bar: number, tag?: string | null): void;
  splitAt(tSec: number): void;
  deleteClip(id: string): void;
  assignSubject(id: string, subject: string): void;
}

export interface EmittersSlice {
  addEmitter(preset: EmitterPreset, tSec: number): void;
  setEmitter(id: string, patch: Partial<Emitter>, tag?: string | null): void;
  deleteEmitter(id: string): void;
  duplicateEmitter(id: string): void;
}

export interface MotionPresetsSlice {
  applyMotionPreset(clipId: string, kind: MotionPreset): void;
}

export interface VariantSlice {
  setVariantProject(v: Variant, mediaIds: string[]): void;
}

export interface StudioState
  extends
    EditorSlice,
    HistorySlice,
    ParamsSlice,
    KeyframesSlice,
    ClipsSlice,
    EmittersSlice,
    MotionPresetsSlice,
    VariantSlice {}

/** a slice of the studio store: sees (and may set) the whole state, provides its own part */
export type StudioSlice<Slice> = StateCreator<StudioState, [], [], Slice>;
