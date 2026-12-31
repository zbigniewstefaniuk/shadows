import { arrangeMedia, usesOf, type MediaUses } from '../../model/media-list.ts';
import type { MediaItem } from '../../model/types.ts';
import { useMedia } from '../../server/media.ts';
import { useProject, useStudio } from '../../store.ts';

interface Wanted {
  query: string;
  types: readonly MediaItem['type'][];
  uses: MediaUses;
}

export function useMediaUses(): MediaUses {
  const clips = useProject(p => p.clips);
  const layers = useProject(p => p.layers);
  const scenePerson = useProject(p => p.scene.scenePerson);
  return usesOf({ clips, layers, scenePerson });
}

export function useMediaShelves({ query, types, uses }: Wanted) {
  const media = useMedia();
  const kind = useStudio(s => s.view.mediaKind);
  const order = useStudio(s => s.view.mediaOrder);
  const offered = media.filter(({ type }) => types.includes(type));
  return arrangeMedia({ media: offered, uses, query, kind: types.length > 1 ? kind : 'all', order });
}
