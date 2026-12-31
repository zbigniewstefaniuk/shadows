import { useStudio, playState, useProject } from '../../store.ts';
import { clipShownAt, findClip } from '../../model/layers.ts';
import { tBar } from '../../model/song.ts';

export function useAssign() {
  const selection = useStudio(s => s.selection);
  const project = useProject(p => p);
  const assignSubject = useStudio(s => s.assignSubject);
  const select = useStudio(s => s.select);
  return (subject: string) => {
    const selected = selection.kind === 'clip' ? findClip(project, selection.id) : undefined;
    const clip = selected ?? clipShownAt(project, tBar(playState().t));
    assignSubject(clip.id, subject);
    select('clip', clip.id);
  };
}
