import { shownClips } from '../model/layers.ts';
import { tBar } from '../model/song.ts';
import type { Clip } from '../model/types.ts';
import { usePreviewWait } from '../scene-preview.ts';
import { usePlay, useProject } from '../store.ts';
import { useClipView } from './use-clip-view.ts';

export function PreviewWait() {
  const isWaiting = usePreviewWait(wait => wait.isWaiting);
  return isWaiting && <ClipWaitedFor />;
}

function ClipWaitedFor() {
  const project = useProject(p => p);
  const clips = shownClips(project);
  const clip = usePlay(({ t }) => clips.findLast(({ start }) => start <= tBar(t)) ?? clips[0]);
  return clip && <WaitingPicture clip={clip} />;
}

function WaitingPicture({ clip }: { clip: Clip }) {
  const { label, picture } = useClipView(clip);
  return (
    <div className="preview-wait" role="status">
      {picture && <img src={picture} alt="" />}
      <p>
        <b>Preparing “{label}”…</b>
        <small>This takes longer the first time after an update.</small>
      </p>
    </div>
  );
}
