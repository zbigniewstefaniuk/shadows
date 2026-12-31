import { LANE_HEIGHT } from '../../../constants.ts';
import type { Clip, Layer } from '../../../model/types.ts';
import { mediaNow } from '../../../server/media.ts';
import { currentProject } from '../../../store.ts';
import { carriedSubject } from '../../library/subject-drag.ts';
import { ClipBlock } from './clip-block.tsx';
import { layerDropAt } from './clip-drop.ts';
import { layerClipMenu } from './clip-menu.ts';
import { ClipTrimHandles } from './clip-trim-handles.tsx';
import { LaneShell } from './lane-shell.tsx';
import { LayerHead } from './layer-head.tsx';
import { SoundStrips } from './sound-strips.tsx';
import { useLayerClipDrag } from './use-layer-clip-drag.ts';

const carriedItem = () => mediaNow().find(item => item.id === carriedSubject());

export function LayerLane({ layer }: { layer: Layer }) {
  const { id, clips, visibility } = layer;
  const layerNow = () => currentProject().layers.find(each => each.id === id) ?? null;
  return (
    <LaneShell
      lane={id}
      look={`layer ${visibility}`}
      height={LANE_HEIGHT.layer}
      clipIds={clips.map(clip => clip.id)}
      dropAt={(bar, snapped) => {
        const drop = layerDropAt(layerNow(), bar, carriedItem());
        return drop.kind === 'replace' ? drop : layerDropAt(layerNow(), snapped, carriedItem());
      }}
    >
      <LayerHead layer={layer} />
      {clips.map(clip => (
        <LayerClip key={clip.id} clip={clip} />
      ))}
      <SoundStrips clips={clips} height={LANE_HEIGHT.layer} />
    </LaneShell>
  );
}

function LayerClip({ clip }: { clip: Clip }) {
  const startDrag = useLayerClipDrag(clip);
  return (
    <ClipBlock clip={clip} startDrag={startDrag} menuAt={bar => layerClipMenu(clip, bar)}>
      <ClipTrimHandles clip={clip} />
    </ClipBlock>
  );
}
