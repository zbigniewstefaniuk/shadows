import { RAY_SCENE_VIDEO } from '../../constants.ts';
import { newScenePicture, pickWorld, pictureSlotsOf } from '../../model/ray-scene.ts';
import type { Clip, MediaItem, RayScene, ScenePicture } from '../../model/types.ts';
import { videoDuration } from '../../model/video-trim.ts';
import type { ClipSlot } from '../../ray-tracer/film/types.ts';
import { worldOf } from '../../ray-tracer/film/worlds.ts';
import { useMedia } from '../../server/media.ts';
import { useStudio } from '../../store.ts';
import { Section } from '../controls/section.tsx';
import { PickerRow, TextRow } from './element-fields.tsx';
import { NumRow } from './num-row.tsx';
import { ScenePicker } from './scene-picker.tsx';
import { SceneSettings } from './scene-settings.tsx';

const NOTHING = 'none';
const PICTURE_LABELS: Record<ClipSlot, string> = { clip: 'Picture', left: 'Left picture', right: 'Right picture' };

export function RaySceneSection({ clip }: { clip: Clip }) {
  const setClip = useStudio(s => s.setClip);
  const { id, rayScene } = clip;
  return (
    <Section title="3D scene" remember="clip-ray-scene">
      <ScenePicker world={rayScene?.world ?? null} onPick={world => setClip(id, pickWorld(clip, world))} />
      {rayScene && <RaySceneFields clip={clip} rayScene={rayScene} />}
    </Section>
  );
}

function RaySceneFields({ clip, rayScene }: { clip: Clip; rayScene: RayScene }) {
  const media = useMedia();
  const setClip = useStudio(s => s.setClip);
  const { world, pictures, words } = rayScene;
  const change = (patch: Partial<RayScene>, tag?: string) =>
    setClip(clip.id, { rayScene: { ...rayScene, ...patch } }, tag);
  const pickPicture = (slot: ClipSlot, mediaId: string) => {
    const { [slot]: _former, ...others } = pictures;
    change({ pictures: mediaId === NOTHING ? others : { ...others, [slot]: newScenePicture(mediaId) } });
  };
  return (
    <>
      <p className="help">
        Drawn behind the particles; pick “No particles” in On screen to show it alone. Colours, grain and the person are
        in Whole project › Look › 3D scene.
      </p>
      {pictureSlotsOf(world).map(slot => (
        <PictureRows
          key={slot}
          label={PICTURE_LABELS[slot]}
          picture={pictures[slot]}
          media={media}
          onPick={mediaId => pickPicture(slot, mediaId)}
          onChange={picture =>
            change({ pictures: { ...pictures, [slot]: picture } }, `ray-scene-video${clip.id}${slot}`)
          }
        />
      ))}
      {worldOf(world).extras.includes('words') && (
        <TextRow key={words} label="Words" value={words} multiline={false} onCommit={next => change({ words: next })} />
      )}
      <SceneSettings key={`${clip.id} ${world}`} clip={clip} rayScene={rayScene} />
    </>
  );
}

interface PictureRowsProps {
  label: string;
  picture: ScenePicture | undefined;
  media: MediaItem[];
  onPick: (mediaId: string) => void;
  onChange: (picture: ScenePicture) => void;
}

function PictureRows({ label, picture, media, onPick, onChange }: PictureRowsProps) {
  const video = media.find(({ id, type }) => id === picture?.media && type === 'video');
  const options = { [NOTHING]: 'No picture', ...Object.fromEntries(media.map(item => [item.id, item.label])) };
  return (
    <>
      <PickerRow label={label} value={picture?.media ?? NOTHING} options={options} onChange={onPick} />
      {picture && video && (
        <>
          <NumRow
            label="Starts at"
            unit="s"
            value={picture.start}
            min={0}
            max={videoDuration(video)}
            step={RAY_SCENE_VIDEO.startStep}
            onChange={start => onChange({ ...picture, start })}
          />
          <NumRow
            label="Speed"
            unit="×"
            value={picture.speed}
            min={RAY_SCENE_VIDEO.slowest}
            max={RAY_SCENE_VIDEO.fastest}
            step={RAY_SCENE_VIDEO.speedStep}
            onChange={speed => onChange({ ...picture, speed })}
          />
        </>
      )}
    </>
  );
}
