import type { ClipSlot } from '../../ray-tracer/film/types.ts';
import { findClip } from '../../model/layers.ts';
import { mainPlaceOf, pictureIn, placesOf, withPicture, type PicturePlace } from '../../model/picture-places.ts';
import type { Clip, Emitter, MediaItem, ScenePicture } from '../../model/types.ts';
import { mediaNow } from '../../server/media.ts';
import { currentProject, studio, useProject, useStudio } from '../../store.ts';
import { useCurrentClip } from '../inspector/use-current-clip.ts';

export type PictureTarget = { place: PicturePlace | null } & (
  | { kind: 'clip'; holder: Clip }
  | { kind: 'emitter'; holder: Emitter }
);

export const mainTargetOf = (clip: Clip): PictureTarget => ({ kind: 'clip', holder: clip, place: mainPlaceOf(clip) });

export function usePictureTarget(): PictureTarget {
  const picking = useStudio(s => s.view.picking);
  const selection = useStudio(s => s.selection);
  const clip = useCurrentClip();
  const emitter = useProject(p =>
    selection.kind === 'emitter' ? p.emitters.find(({ id }) => id === selection.id) : undefined,
  );
  if (picking && emitter) return { kind: 'emitter', holder: emitter, place: picking };
  if (picking && placesOf(clip).includes(picking)) return { kind: 'clip', holder: clip, place: picking };
  return mainTargetOf(clip);
}

export const typesFor = ({ kind, place }: PictureTarget): readonly MediaItem['type'][] =>
  kind === 'emitter' || place === 'logo' || place === 'photo' ? ['photo'] : ['photo', 'video'];

export const isSceneSlot = (place: PicturePlace): place is ClipSlot =>
  place === 'clip' || place === 'left' || place === 'right';

function formerPicture({ holder, place }: PictureTarget, mediaId: string): ScenePicture | undefined {
  if (!place || !isSceneSlot(place)) return undefined;
  return studio()
    .past.map(project => findClip(project, holder.id)?.rayScene?.pictures[place])
    .findLast(picture => picture?.media === mediaId);
}

export function putPicture(target: PictureTarget, mediaId: string) {
  const { kind, holder, place } = target;
  if (!place) {
    studio().setStatus('This 3D scene shows no picture.');
    return;
  }
  if (pictureIn(holder, place) === mediaId) return;
  const patch = withPicture(holder, { place, mediaId, former: formerPicture(target, mediaId) });
  if (kind === 'clip') studio().setClip(holder.id, patch);
  else studio().setEmitter(holder.id, patch);
}

export function replaceSubject({ clipId, subject }: { clipId: string; subject: string }) {
  const clip = findClip(currentProject(), clipId);
  const isPicture = mediaNow().some(({ id }) => id === subject);
  if (clip && isPicture) putPicture(mainTargetOf(clip), subject);
  else studio().assignSubject(clipId, subject);
}
