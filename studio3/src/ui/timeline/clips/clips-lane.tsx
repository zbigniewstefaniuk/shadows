import { LANE_HEIGHT, MAIN_LANE } from '../../../constants.ts';
import { currentProject, studio, useProject } from '../../../store.ts';
import { LaneHead } from '../lane-head.tsx';
import { pictureDropAt } from './clip-drop.ts';
import { CutHandle } from './cut-handle.tsx';
import { LaneShell } from './lane-shell.tsx';
import { MainClip } from './main-clip.tsx';
import { SoundStrips } from './sound-strips.tsx';

export function ClipsLane() {
  const clips = useProject(p => p.clips);
  return (
    <LaneShell
      lane={MAIN_LANE}
      look="clips"
      height={LANE_HEIGHT.clips}
      clipIds={clips.map(clip => clip.id)}
      dropAt={bar => pictureDropAt(currentProject().clips, bar, studio().view.snap)}
    >
      <LaneHead
        title="Main"
        tone="image"
        meta={`${clips.length} clips`}
        hint="The film from start to end. Drag a clip onto another to swap them, between two to move it, or up onto a layer · drag an edge to move the cut · C = cut tool · right-click for more"
      />
      {clips.map(clip => (
        <MainClip key={clip.id} clip={clip} />
      ))}
      {clips.slice(1).map((clip, index) => (
        <CutHandle key={clip.id} index={index + 1} before={clips[index]} clip={clip} />
      ))}
      <SoundStrips clips={clips} height={LANE_HEIGHT.clips} />
    </LaneShell>
  );
}
