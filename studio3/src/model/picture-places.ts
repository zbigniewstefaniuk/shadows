import type { ClipSlot } from '../ray-tracer/film/types.ts';
import { elementOf, elementSubject, mediaIdsOf, showsNoForm } from './elements.ts';
import { newScenePicture, pictureSlotsOf } from './ray-scene.ts';
import type { ElementKind, RayScene, ScenePicture } from './types.ts';

export type PicturePlace = ClipSlot | 'subject' | 'logo' | 'photo';

export interface PictureHolder {
  subject: string;
  rayScene?: RayScene;
}
interface Filling {
  place: PicturePlace;
  mediaId: string;
  former?: ScenePicture;
}

export const PLACE_LABELS: Record<PicturePlace, string> = {
  clip: 'Picture',
  left: 'Left picture',
  right: 'Right picture',
  subject: 'Picture',
  logo: 'Logo image',
  photo: 'Photo',
};

const ELEMENT_PLACES: Record<ElementKind, readonly PicturePlace[]> = {
  text: [],
  empty: [],
  logo: ['logo'],
  logoPhoto: ['logo', 'photo'],
};

export function placesOf({ subject, rayScene }: PictureHolder): readonly PicturePlace[] {
  const element = elementOf(subject);
  return [
    ...(rayScene ? pictureSlotsOf(rayScene.world) : []),
    ...(element ? ELEMENT_PLACES[element.kind] : []),
    'subject',
  ];
}

export function mainPlaceOf({ subject, rayScene }: PictureHolder): PicturePlace | null {
  const slot = rayScene && pictureSlotsOf(rayScene.world).at(0);
  if (slot) return slot;
  return rayScene && showsNoForm(subject) ? null : 'subject';
}

export function pictureIn({ subject, rayScene }: PictureHolder, place: PicturePlace): string | undefined {
  const element = elementOf(subject);
  switch (place) {
    case 'clip':
    case 'left':
    case 'right':
      return rayScene?.pictures[place]?.media;
    case 'subject':
      return element ? undefined : mediaIdsOf(subject).at(0);
    case 'logo':
      return element?.kind === 'logo' || element?.kind === 'logoPhoto' ? element.logo : undefined;
    case 'photo':
      return element?.kind === 'logoPhoto' ? element.photo : undefined;
  }
}

export function withPicture({ subject, rayScene }: PictureHolder, filling: Filling): Partial<PictureHolder> {
  const { place, mediaId, former } = filling;
  const element = elementOf(subject);
  switch (place) {
    case 'clip':
    case 'left':
    case 'right': {
      if (!rayScene) return {};
      const pictures = { ...rayScene.pictures, [place]: former ?? newScenePicture(mediaId) };
      return { rayScene: { ...rayScene, pictures } };
    }
    case 'subject':
      return { subject: mediaId };
    case 'logo':
      return element?.kind === 'logo' || element?.kind === 'logoPhoto'
        ? { subject: elementSubject({ ...element, logo: mediaId }) }
        : {};
    case 'photo':
      return element?.kind === 'logoPhoto' ? { subject: elementSubject({ ...element, photo: mediaId }) } : {};
  }
}

export function withoutPicture({ rayScene }: PictureHolder, slot: ClipSlot): Partial<PictureHolder> {
  if (!rayScene) return {};
  const { [slot]: _removed, ...pictures } = rayScene.pictures;
  return { rayScene: { ...rayScene, pictures } };
}
