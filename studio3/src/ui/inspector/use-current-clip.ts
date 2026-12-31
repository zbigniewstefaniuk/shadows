import { clipShownAt, findClip } from '../../model/layers.ts';
import { tBar } from '../../model/song.ts';
import { usePlay, useProject, useStudio } from '../../store.ts';

export function useCurrentClip() {
  const selection = useStudio(s => s.selection);
  const project = useProject(p => p);
  const selected = selection.kind === 'clip' ? findClip(project, selection.id) : undefined;
  const underPlayhead = usePlay(s => clipShownAt(project, tBar(s.t)).id);
  return selected ?? findClip(project, underPlayhead) ?? project.clips[0];
}
