/* The studio's stores (editor + playback) and their public API; the slices live in ./store/. */
import { create } from 'zustand';
import { setAutoFreeze } from 'immer';
import type { Project } from './model/types.ts';
import { loaded } from './store/helpers.ts';
import { playStore, type PlayState } from './store/play.ts';
import { clipsSlice } from './store/slices/clips.ts';
import { editorSlice } from './store/slices/editor.ts';
import { emittersSlice } from './store/slices/emitters.ts';
import { historySlice } from './store/slices/history.ts';
import { keyframesSlice } from './store/slices/keyframes.ts';
import { motionPresetsSlice } from './store/slices/motionPresets.ts';
import { paramsSlice } from './store/slices/params.ts';
import { variantSlice } from './store/slices/variant.ts';
import type { StudioState } from './store/types.ts';

export type {
  Quality,
  InspectorTab,
  LibraryTab,
  View,
  FoundKey,
  ValueClipboard,
  ClipboardKey,
  DragReadout,
  KeyDragBase,
  ClipPatch,
  MotionPreset,
  PasteWhat,
  StudioState,
} from './store/types.ts';
export type { PlayState } from './store/play.ts';
export { ensureKeyIds, findKey } from './store/helpers.ts';
export { loadProject } from './store/persistence.ts';

setAutoFreeze(false); // project objects stay plain (the engine and tests may read them freely)

export const useStudio = create<StudioState>()((...a) => ({
  ...editorSlice(...a),
  ...historySlice(...a),
  ...paramsSlice(...a),
  ...keyframesSlice(...a),
  ...clipsSlice(...a),
  ...emittersSlice(...a),
  ...motionPresetsSlice(...a),
  ...variantSlice(...a),
}));

/* playback lives in a tiny separate store so 60 fps time updates don't re-render the editor */
export const usePlay = create<PlayState>()(playStore);

/* plain (non-hook) accessors for event handlers — React Compiler treats anything named use* as a hook */
export const studio = () => useStudio.getState();
export const playState = () => usePlay.getState();
/** the loaded project, for event handlers (the editor only renders once one is loaded) */
export const currentProject = (): Project => loaded(useStudio.getState().project);
/** subscribe to part of the loaded project; for components that render only once a project is loaded */
export function useProject<T>(selector: (p: Project) => T): T {
  return useStudio(s => selector(loaded(s.project)));
}
export { VARIANTS } from './model/project.ts';
export { barT, tBar, BAR_START, BAR_END } from './model/song.ts';
