import { create } from 'zustand';
import { setAutoFreeze } from 'immer';
import type { Project } from './model/types.ts';
import { loaded } from './store/helpers.ts';
import { onSaveStatus } from './store/persistence.ts';
import { playStore, type PlayState } from './store/play.ts';
import { clipsSlice } from './store/slices/clips.ts';
import { editorSlice } from './store/slices/editor.ts';
import { emittersSlice } from './store/slices/emitters.ts';
import { historySlice } from './store/slices/history.ts';
import { keyframesSlice } from './store/slices/keyframes.ts';
import { layersSlice } from './store/slices/layers.ts';
import { motionPresetsSlice } from './store/slices/motion-presets.ts';
import { paramsSlice } from './store/slices/params.ts';
import type { StudioState } from './store/types.ts';

export type {
  Quality,
  InspectorTab,
  LibraryTab,
  FoldableLane,
  LaneFold,
  FilmView,
  Keying,
  Hearing,
  SceneSettingsShown,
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
export { readoutTime, type PlayState } from './store/play.ts';
export { ensureKeyIds, findKey } from './store/helpers.ts';

setAutoFreeze(false);

export const useStudio = create<StudioState>()((...a) => ({
  ...editorSlice(...a),
  ...historySlice(...a),
  ...paramsSlice(...a),
  ...keyframesSlice(...a),
  ...clipsSlice(...a),
  ...layersSlice(...a),
  ...emittersSlice(...a),
  ...motionPresetsSlice(...a),
}));

onSaveStatus(save => useStudio.setState({ save }));

export const usePlay = create<PlayState>()(playStore);

export const studio = () => useStudio.getState();
export const playState = () => usePlay.getState();
export const currentProject = (): Project => loaded(useStudio.getState().project);
export function useProject<T>(selector: (p: Project) => T): T {
  return useStudio(s => selector(loaded(s.project)));
}
