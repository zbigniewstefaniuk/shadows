import { pictureSlotsOf } from '../../model/ray-scene.ts';
import type { Clip, RayScene, ScenePicture } from '../../model/types.ts';
import type { ClipSlot } from '../../ray-tracer/film/types.ts';
import { useMedia } from '../../server/media.ts';
import { studio } from '../../store.ts';
import { Section } from '../controls/section.tsx';
import { LargePictureButton, PictureRow } from './picture-button.tsx';
import { SceneVideo } from './scene-video/scene-video.tsx';
import { SubjectPicker } from './subject-picker.tsx';

export function PictureSection({ clip }: { clip: Clip }) {
  const { id, rayScene, subject } = clip;
  if (!rayScene)
    return (
      <Section title="Picture" remember="clip-picture">
        <SubjectPicker
          key={id}
          label="On screen"
          subject={subject}
          mediaLabel="Photo or video"
          onChange={next => studio().setClip(id, { subject: next })}
        />
      </Section>
    );
  const slots = pictureSlotsOf(rayScene.world);
  if (!slots.length) return null;
  return (
    <Section title="Picture" remember="clip-picture">
      {slots.map(slot => (
        <ScenePictureFields key={slot} clip={clip} rayScene={rayScene} slot={slot} />
      ))}
    </Section>
  );
}

interface ScenePictureFieldsProps {
  clip: Clip;
  rayScene: RayScene;
  slot: ClipSlot;
}

function ScenePictureFields({ clip, rayScene, slot }: ScenePictureFieldsProps) {
  const picture = rayScene.pictures[slot];
  const video = useMedia().find(({ id, type }) => id === picture?.media && type === 'video');
  const change = (next: ScenePicture) => {
    const pictures = { ...rayScene.pictures, [slot]: next };
    studio().setClip(clip.id, { rayScene: { ...rayScene, pictures } }, `ray-scene-video${clip.id}${slot}`);
  };
  return (
    <>
      {slot === 'clip' ? (
        <LargePictureButton place={slot} mediaId={picture?.media} />
      ) : (
        <PictureRow place={slot} mediaId={picture?.media} />
      )}
      {picture && video && <SceneVideo clip={clip} item={video} picture={picture} onChange={change} />}
    </>
  );
}
