import { clipNumber, layerOf } from '../../model/layers.ts';
import { PLACE_LABELS } from '../../model/picture-places.ts';
import { useProject, useStudio } from '../../store.ts';
import type { PictureTarget } from '../media/picture-target.ts';

export function MediaFoot({ target }: { target: PictureTarget }) {
  const importing = useStudio(s => s.importing);
  const name = useProject(p => {
    if (target.kind === 'emitter') return target.holder.name;
    const layer = layerOf(p, target.holder.id);
    return `clip ${clipNumber(p, target.holder.id)}${layer ? ` on ${layer.name}` : ''}`;
  });
  if (importing.state === 'working') return <div className="media-foot">Importing {importing.fileName}…</div>;
  if (!target.place)
    return <div className="media-foot">The scene of {name} shows no picture. Drag one onto another clip.</div>;
  return (
    <div className="media-foot">
      <span>
        Click puts it in{' '}
        <b>
          {name} · {PLACE_LABELS[target.place]}
        </b>
      </span>
    </div>
  );
}
