import { paramSpec } from '../../model/project.ts';
import { useProject, useStudio, type FoldableLane } from '../../store.ts';
import { animatedPaths } from './labels.ts';
import { NO_KEYS } from './layout.ts';

export const useSelectedKeyIds = (): string[] =>
  useStudio(s => (s.selection.kind === 'key' ? s.selection.ids : NO_KEYS));

export const useAnimatedPaths = (): string[] => animatedPaths(useProject(p => p.anim));

export function useGraphPath(): string {
  const focused = useStudio(s => s.focusParam);
  const [firstAnimated = 'motion.rotY'] = useAnimatedPaths();
  return paramSpec(focused) ? focused : firstAnimated;
}

export function useLaneFold(lane: FoldableLane) {
  const state = useStudio(s => s.view[lane]);
  const setView = useStudio(s => s.setView);
  return { state, toggle: () => setView({ [lane]: state === 'open' ? 'folded' : 'open' }) };
}
