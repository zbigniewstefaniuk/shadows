/* The clip the Inspector edits: the selected one, else the one under the playhead. */
import { useStudio, usePlay, useProject } from '../../store.ts';
import { tBar } from '../../model/song.ts';
import type { Clip } from '../../model/types.ts';

const clipIdAt = (clips: Clip[], t: number) => {
  const bar = tBar(t);
  return (clips.find(x => bar < x.end) || clips[clips.length - 1]).id;
};

/* the selected clip, or the one under the playhead — re-renders only when that clip changes, not on every tick */
export function useCurrentClip() {
  const selection = useStudio(s => s.selection),
    clips = useProject(p => p.clips),
    underPlayhead = usePlay(s => clipIdAt(clips, s.t));
  const id =
    selection.kind === 'clip' && selection.id && clips.some(x => x.id === selection.id) ? selection.id : underPlayhead;
  return clips.find(x => x.id === id) || clips[0];
}
