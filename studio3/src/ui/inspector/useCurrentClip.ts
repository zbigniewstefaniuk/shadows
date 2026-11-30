import { useStudio, usePlay, useProject } from '../../store.ts';
import { tBar } from '../../model/song.ts';
import type { Clip } from '../../model/types.ts';

const clipIdAt = (clips: Clip[], t: number) => {
  const bar = tBar(t);
  return (clips.find(x => bar < x.end) || clips[clips.length - 1]).id;
};

export function useCurrentClip() {
  const selection = useStudio(s => s.selection);
  const clips = useProject(p => p.clips);
  const underPlayhead = usePlay(s => clipIdAt(clips, s.t));
  const id =
    selection.kind === 'clip' && selection.id && clips.some(x => x.id === selection.id) ? selection.id : underPlayhead;
  return clips.find(x => x.id === id) || clips[0];
}
