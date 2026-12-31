import { LANE_HEIGHT, NEW_LAYER_LANE } from '../../../constants.ts';
import { mediaNow } from '../../../server/media.ts';
import { carriedSubject } from '../../library/subject-drag.ts';
import { LaneHead } from '../lane-head.tsx';
import { layerDropAt } from './clip-drop.ts';
import { LaneShell } from './lane-shell.tsx';

export function NewLayerStrip() {
  return (
    <LaneShell
      lane={NEW_LAYER_LANE}
      look="new-layer"
      height={LANE_HEIGHT.newLayer}
      clipIds={[]}
      dropAt={(_bar, snapped) =>
        layerDropAt(
          null,
          snapped,
          mediaNow().find(item => item.id === carriedSubject()),
        )
      }
    >
      <LaneHead
        title="Layers"
        tone="layer"
        hint="A clip on a layer covers everything below it, and can sit anywhere in the song"
      />
      <div className="lane-empty">Drop a photo, a video or a clip here to put it on a new layer</div>
    </LaneShell>
  );
}
