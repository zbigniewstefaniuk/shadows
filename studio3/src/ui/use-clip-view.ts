import { raySceneLabel, shownMediaOf, showsOnlyScene } from '../model/ray-scene.ts';
import type { Clip } from '../model/types.ts';
import { useScenePictures } from '../ray-scene-frames.ts';
import { stillOf, useMedia } from '../server/media.ts';
import { scenePictureOf } from './inspector/scene-pictures.ts';
import { useSubjectView } from './use-subject-view.ts';

export function useScenePicture({ id, rayScene }: Clip): string | undefined {
  const media = useMedia();
  const drawn = useScenePictures(pictures => pictures[id]);
  if (!rayScene) return undefined;
  if (drawn) return drawn;
  const item = media.find(entry => entry.id === shownMediaOf(rayScene));
  return item ? stillOf(item) : scenePictureOf(rayScene.world);
}

export function useClipView(clip: Clip) {
  const media = useMedia();
  const subject = useSubjectView(clip.subject);
  const { rayScene } = clip;
  const scenePicture = useScenePicture(clip);
  const hasOnlyScene = showsOnlyScene(clip);
  const still = subject.item && stillOf(subject.item);
  return {
    ...subject,
    label: rayScene && hasOnlyScene ? raySceneLabel(rayScene, media) : subject.label,
    picture: hasOnlyScene ? scenePicture : (still ?? scenePicture),
  };
}
