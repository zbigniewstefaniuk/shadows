import { useState } from 'react';
import { PICTURE_USES_SHOWN } from '../../constants.ts';
import { clipNumber } from '../../model/layers.ts';
import type { Clip, MediaItem } from '../../model/types.ts';
import { useScenePictures } from '../../ray-scene-frames.ts';
import { stillOf } from '../../server/media.ts';
import { studio, useProject } from '../../store.ts';
import { SkimmedVideo } from '../media/skimmed-video.tsx';

interface Size {
  width: number;
  height: number;
}
interface PicturePaneProps {
  item: MediaItem;
  second: number | null;
  clips: readonly Clip[];
}

const has3d = ({ type, depth, rgbd }: MediaItem) => (type === 'photo' ? depth !== undefined : rgbd === true);

function factsOf(item: MediaItem, size: Size | null): string {
  return [
    item.type === 'photo' ? 'Photo' : 'Video',
    item.duration ? `${Math.round(item.duration)} s` : '',
    size ? `${size.width} × ${size.height}` : '',
    has3d(item) ? '3D depth' : 'no depth',
  ]
    .filter(Boolean)
    .join(' · ');
}

export function PicturePane({ item, second, clips }: PicturePaneProps) {
  const [size, setSize] = useState<Size | null>(null);
  const project = useProject(p => p);
  const still = stillOf(item);
  return (
    <aside className="picture-pane">
      <div className="picture-whole" style={{ backgroundImage: `url(${still})` }}>
        {item.type === 'photo' ? (
          <img
            src={`/${item.src}`}
            alt=""
            onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) =>
              setSize({ width: naturalWidth, height: naturalHeight })
            }
          />
        ) : (
          <SkimmedVideo src={`/${item.src}`} second={second ?? 0} onSize={setSize} />
        )}
      </div>
      <div className="picture-facts">
        <b>{item.label}</b>
        <p>{factsOf(item, size)}</p>
        <p>
          {clips.length === 0 ? 'Not used yet' : `Used in ${clips.length} ${clips.length === 1 ? 'clip' : 'clips'}`}
        </p>
        <div className="picture-uses">
          {clips.slice(0, PICTURE_USES_SHOWN).map(clip => (
            <ClipUse key={clip.id} clip={clip} number={clipNumber(project, clip.id)} still={still} />
          ))}
        </div>
        <p className="picture-keys">Arrows look · Enter puts it in · Esc closes</p>
      </div>
    </aside>
  );
}

function ClipUse({ clip, number, still }: { clip: Clip; number: number; still: string }) {
  const drawnScene = useScenePictures(pictures => pictures[clip.id]);
  return (
    <button title={`Go to clip ${number}`} onClick={() => studio().select('clip', clip.id)}>
      <img src={drawnScene ?? still} alt="" />
      <small>{number}</small>
    </button>
  );
}
