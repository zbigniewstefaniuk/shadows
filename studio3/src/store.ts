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
export { loadProject, rememberedSong, rememberSong } from './store/persistence.ts';

setAutoFreeze(false);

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

export const usePlay = create<PlayState>()(playStore);

export const studio = () => useStudio.getState();
export const playState = () => usePlay.getState();
export const currentProject = (): Project => loaded(useStudio.getState().project);
export function useProject<T>(selector: (p: Project) => T): T {
  return useStudio(s => selector(loaded(s.project)));
}
