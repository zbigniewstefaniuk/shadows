import { elementOf, elementSubject } from './elements.ts';
import type { Clip, MediaItem, Project, RayScene } from './types.ts';

type Renaming = (mediaId: string) => string;
export type StandIns = ReadonlyMap<string, string>;

function inSubject(subject: string, renamed: Renaming): string {
  const element = elementOf(subject);
  switch (element?.kind) {
    case undefined:
      return renamed(subject);
    case 'logo':
      return elementSubject({ ...element, logo: renamed(element.logo) });
    case 'logoPhoto':
      return elementSubject({ ...element, logo: renamed(element.logo), photo: renamed(element.photo) });
    case 'text':
    case 'empty':
      return subject;
  }
}

function inScene(scene: RayScene, renamed: Renaming): RayScene {
  const pictures = Object.entries(scene.pictures).map(([slot, picture]) => [
    slot,
    { ...picture, media: renamed(picture.media) },
  ]);
  return {
    ...scene,
    pictures: Object.fromEntries(pictures) as RayScene['pictures'],
    ...(scene.person ? { person: renamed(scene.person) } : {}),
  };
}

function inClip(clip: Clip, renamed: Renaming): Clip {
  const { subject, rayScene, formerScenes } = clip;
  return {
    ...clip,
    subject: inSubject(subject, renamed),
    ...(rayScene ? { rayScene: inScene(rayScene, renamed) } : {}),
    ...(formerScenes
      ? {
          formerScenes: Object.fromEntries(
            Object.entries(formerScenes).map(([world, scene]) => [world, inScene(scene, renamed)]),
          ),
        }
      : {}),
  };
}

function withMediaIds(project: Project, renamed: Renaming): Project {
  const { clips, layers, emitters, scene } = project;
  return {
    ...project,
    clips: clips.map(clip => inClip(clip, renamed)),
    layers: layers.map(layer => ({ ...layer, clips: layer.clips.map(clip => inClip(clip, renamed)) })),
    emitters: emitters.map(emitter => ({ ...emitter, subject: inSubject(emitter.subject, renamed) })),
    scene: { ...scene, scenePerson: renamed(scene.scenePerson) },
  };
}

export function mediaIdsIn(project: Project): ReadonlySet<string> {
  const ids = new Set<string>();
  withMediaIds(project, id => {
    ids.add(id);
    return id;
  });
  return ids;
}

export function standInsOf(media: readonly MediaItem[]): StandIns {
  const known = new Set(media.map(({ id }) => id));
  return new Map(
    media.flatMap(({ id, replaces = [] }) =>
      replaces.filter(former => !known.has(former)).map((former): [string, string] => [former, id]),
    ),
  );
}

export function withStandIns(project: Project, standIns: StandIns): Project {
  const isAffected = [...mediaIdsIn(project)].some(id => standIns.has(id));
  return isAffected ? withMediaIds(project, id => standIns.get(id) ?? id) : project;
}
