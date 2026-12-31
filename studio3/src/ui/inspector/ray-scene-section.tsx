import { newScenePicture, pickWorld, pictureSlotsOf, showsPerson } from '../../model/ray-scene.ts';
import type { Clip, MediaItem, RayScene, ScenePicture } from '../../model/types.ts';
import type { ClipSlot } from '../../ray-tracer/film/types.ts';
import { worldOf } from '../../ray-tracer/film/worlds.ts';
import { useMedia } from '../../server/media.ts';
import { useStudio } from '../../store.ts';
import { figureOptions } from '../controls/figure-options.ts';
import { Section } from '../controls/section.tsx';
import { PickerRow, TextRow } from './element-fields.tsx';
import { ScenePicker } from './scene-picker.tsx';
import { SceneSettings } from './scene-settings.tsx';
import { SceneVideo } from './scene-video/scene-video.tsx';

const NOTHING = 'none';
const PROJECT_PERSON = 'project';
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
  const { world, pictures, words, person } = rayScene;
  const change = (patch: Partial<RayScene>, tag?: string) =>
    setClip(clip.id, { rayScene: { ...rayScene, ...patch } }, tag);
  const pickPicture = (slot: ClipSlot, mediaId: string) => {
    const { [slot]: _former, ...others } = pictures;
    change({ pictures: mediaId === NOTHING ? others : { ...others, [slot]: newScenePicture(mediaId) } });
  };
  const pickPerson = (picked: string) => {
    const { person: _former, ...others } = rayScene;
    setClip(clip.id, { rayScene: picked === PROJECT_PERSON ? others : { ...others, person: picked } });
  };
  return (
    <>
      <p className="help">
        Drawn behind the particles; pick “No particles” in On screen to show it alone. Colours, grain and the usual
        person are in Whole project › Look › 3D scene.
      </p>
      {pictureSlotsOf(world).map(slot => (
        <PictureRows
          key={slot}
          clip={clip}
          label={PICTURE_LABELS[slot]}
          picture={pictures[slot]}
          media={media}
          onPick={mediaId => pickPicture(slot, mediaId)}
          onChange={picture =>
            change({ pictures: { ...pictures, [slot]: picture } }, `ray-scene-video${clip.id}${slot}`)
          }
        />
      ))}
      {showsPerson(world) && (
        <PickerRow
          label="Person"
          value={person ?? PROJECT_PERSON}
          options={{ [PROJECT_PERSON]: 'As in whole project', ...figureOptions(media) }}
          onChange={pickPerson}
        />
      )}
      {worldOf(world).extras.includes('words') && (
        <TextRow key={words} label="Words" value={words} multiline={false} onCommit={next => change({ words: next })} />
      )}
      <SceneSettings key={`${clip.id} ${world}`} clip={clip} rayScene={rayScene} />
    </>
  );
}

interface PictureRowsProps {
  clip: Clip;
  label: string;
  picture: ScenePicture | undefined;
  media: MediaItem[];
  onPick: (mediaId: string) => void;
  onChange: (picture: ScenePicture) => void;
}

function PictureRows({ clip, label, picture, media, onPick, onChange }: PictureRowsProps) {
  const video = media.find(({ id, type }) => id === picture?.media && type === 'video');
  const options = { [NOTHING]: 'No picture', ...Object.fromEntries(media.map(item => [item.id, item.label])) };
  return (
    <>
      <PickerRow label={label} value={picture?.media ?? NOTHING} options={options} onChange={onPick} />
      {picture && video && <SceneVideo clip={clip} item={video} picture={picture} onChange={onChange} />}
    </>
  );
}
