import { PLACE_LABELS, type PicturePlace } from '../../model/picture-places.ts';
import type { MediaItem } from '../../model/types.ts';
import { stillOf, useMedia } from '../../server/media.ts';
import { studio, useStudio } from '../../store.ts';
import { PopupArrows } from '../controls/icons.tsx';

interface PictureButtonProps {
  place: PicturePlace;
  mediaId: string | undefined;
}

const factsOf = ({ type, duration }: MediaItem) =>
  type === 'photo' ? 'Photo' : `Video${duration ? ` · ${Math.round(duration)} s` : ''}`;

function usePictureButton({ place, mediaId }: PictureButtonProps) {
  const item = useMedia().find(({ id }) => id === mediaId);
  const isOpen = useStudio(s => s.view.picking === place);
  return {
    item,
    name: item?.label ?? (mediaId ? `Missing · ${mediaId}` : 'No picture yet'),
    action: mediaId ? 'Replace' : 'Choose',
    button: {
      'aria-expanded': isOpen,
      onClick: () => studio().setView({ picking: isOpen ? null : place }),
    },
  };
}

export function LargePictureButton(props: PictureButtonProps) {
  const { item, name, action, button } = usePictureButton(props);
  return (
    <button className="picture-large" {...button}>
      {item && <img src={stillOf(item)} alt="" />}
      <span className="picture-name">
        {name}
        {item && <small>{factsOf(item)}</small>}
      </span>
      <em>{action}</em>
    </button>
  );
}

export function PictureRow(props: PictureButtonProps) {
  const { item, name, action, button } = usePictureButton(props);
  return (
    <div className="row">
      <div className="lab static">{PLACE_LABELS[props.place]}</div>
      <div className="ctl">
        <button className="pop picture-small" title={`${action} ${name}`} {...button}>
          {item && <img src={stillOf(item)} alt="" />}
          <span className="pop-val">{name}</span>
          <span className="pop-icon">
            <PopupArrows />
          </span>
        </button>
      </div>
      <span />
    </div>
  );
}
