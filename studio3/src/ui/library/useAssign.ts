import { useStudio, playState, useProject } from '../../store.ts';
import { tBar } from '../../model/song.ts';

export function useAssign() {
  const selection = useStudio(s => s.selection);
  const clips = useProject(p => p.clips);
  const assignSubject = useStudio(s => s.assignSubject);
  const select = useStudio(s => s.select);
  return (subject: string) => {
    let clip = selection.kind === 'clip' && selection.id ? clips.find(x => x.id === selection.id) : undefined;
    if (!clip) {
      const bar = tBar(playState().t);
      clip = clips.find(x => bar < x.end) || clips[clips.length - 1];
    }
    assignSubject(clip.id, subject);
    select('clip', clip.id);
  };
}
