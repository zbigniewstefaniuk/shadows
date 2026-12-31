import { pickWorld, showsPerson } from '../../model/ray-scene.ts';
import type { Clip, RayScene } from '../../model/types.ts';
import { worldOf } from '../../ray-tracer/film/worlds.ts';
import { useMedia } from '../../server/media.ts';
import { useStudio } from '../../store.ts';
import { figureOptions } from '../controls/figure-options.ts';
import { Section } from '../controls/section.tsx';
import { PickerRow, TextRow } from './element-fields.tsx';
import { ScenePicker } from './scene-picker.tsx';
import { SceneSettings } from './scene-settings.tsx';

const PROJECT_PERSON = 'project';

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
  const { world, words, person } = rayScene;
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
      {showsPerson(world) && (
        <PickerRow
          label="Person"
          value={person ?? PROJECT_PERSON}
          options={{ [PROJECT_PERSON]: 'As in whole project', ...figureOptions(media) }}
          onChange={pickPerson}
        />
      )}
      {worldOf(world).extras.includes('words') && (
        <TextRow
          key={words}
          label="Words"
          value={words}
          multiline={false}
          onCommit={next => setClip(clip.id, { rayScene: { ...rayScene, words: next } })}
        />
      )}
      <SceneSettings key={`${clip.id} ${world}`} clip={clip} rayScene={rayScene} />
    </>
  );
}
