import { SAME_BAR } from '../../constants.ts';
import { showsNoForm } from '../../model/elements.ts';
import { clipShownAt } from '../../model/layers.ts';
import { barT } from '../../model/song.ts';
import type { Clip } from '../../model/types.ts';
import { useCompiled } from '../../runtime.ts';
import { useProject } from '../../store.ts';

export function useHasParticles({ subject, start, end }: Clip): boolean {
  const hasForm = useProject(p => {
    const neighbours = [start - SAME_BAR, end + SAME_BAR].map(bar => clipShownAt(p, bar).subject);
    return !showsNoForm(subject, ...neighbours);
  });
  const hasEmitter = useCompiled(({ latest }) =>
    latest?.emitters.some(({ live }) => live.some(({ from, to }) => from < barT(end) && to > barT(start))),
  );
  return hasForm || hasEmitter === true;
}
