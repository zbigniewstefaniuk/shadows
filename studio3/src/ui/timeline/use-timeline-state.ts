import { useShallow } from 'zustand/react/shallow';
import type { Selection } from '../../model/types.ts';
import { paramSpec } from '../../model/project.ts';
import { studio, useProject, useStudio, type FoldableLane } from '../../store.ts';
import { pathOnClip } from '../../model/own-settings.ts';
import { useCurrentClip } from '../inspector/use-current-clip.ts';
import { animatedPaths, keyRows } from './labels.ts';
import { NO_KEYS } from './layout.ts';

const keyIdsIn = (selection: Selection): string[] => (selection.kind === 'key' ? selection.ids : NO_KEYS);

export const selectedKeyIds = (): string[] => keyIdsIn(studio().selection);
export const useSelectedKeyIds = (): string[] => useStudio(s => keyIdsIn(s.selection));

export const useKeyRows = (): string[] => useProject(useShallow(p => keyRows(p.anim)));

export function useGraphPath(): string {
  const focused = useStudio(s => s.focusParam);
  const firstAnimated = useProject(p => animatedPaths(p.anim)[0] ?? 'motion.rotY');
  const path = paramSpec(focused) ? focused : firstAnimated;
  const clip = useCurrentClip();
  const onClip = useProject(p => pathOnClip(p, clip, path));
  return useStudio(s => s.selection.kind) === 'key' ? path : onClip;
}

export function useLaneFold(lane: FoldableLane) {
  const state = useStudio(s => s.view[lane]);
  const setView = useStudio(s => s.setView);
  return { state, toggle: () => setView({ [lane]: state === 'open' ? 'folded' : 'open' }) };
}
