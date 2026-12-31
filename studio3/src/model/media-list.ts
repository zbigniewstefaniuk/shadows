import { mediaIdsOf } from './elements.ts';
import { allClips } from './layers.ts';
import { matchesQuery } from './project-list.ts';
import { showsPerson } from './ray-scene.ts';
import type { Clip, MediaItem, Project } from './types.ts';

export type MediaKind = 'all' | MediaItem['type'];
export type MediaOrder = 'used' | 'newest' | 'name';
export type MediaUses = ReadonlyMap<string, readonly Clip[]>;

export interface MediaShelf {
  title: string;
  items: MediaItem[];
}
interface Film extends Pick<Project, 'clips' | 'layers'> {
  scenePerson: string;
}
interface Arrangement {
  media: readonly MediaItem[];
  uses: MediaUses;
  query: string;
  kind: MediaKind;
  order: MediaOrder;
}

function mediaIdsIn({ subject, rayScene }: Clip, scenePerson: string): Set<string> {
  const pictures = Object.values(rayScene?.pictures ?? {}).map(({ media }) => media);
  const person = rayScene && showsPerson(rayScene.world) ? [rayScene.person ?? scenePerson] : [];
  return new Set([...mediaIdsOf(subject), ...pictures, ...person]);
}

export function usesOf(film: Film): MediaUses {
  const uses = new Map<string, Clip[]>();
  for (const clip of allClips(film))
    for (const id of mediaIdsIn(clip, film.scenePerson)) uses.set(id, [...(uses.get(id) ?? []), clip]);
  return uses;
}

export function arrangeMedia({ media, uses, query, kind, order }: Arrangement): MediaShelf[] {
  const useCount = ({ id }: MediaItem) => uses.get(id)?.length ?? 0;
  const newest = media
    .filter(item => (kind === 'all' || item.type === kind) && matchesQuery({ text: `${item.label} ${item.id}`, query }))
    .toReversed();
  if (order === 'newest') return [{ title: '', items: newest }];
  if (order === 'name') return [{ title: '', items: newest.toSorted((a, b) => a.label.localeCompare(b.label)) }];
  const used = newest.filter(item => useCount(item) > 0).toSorted((a, b) => useCount(b) - useCount(a));
  const unused = newest.filter(item => useCount(item) === 0);
  return [
    { title: 'In this film', items: used },
    { title: 'Not used yet', items: unused },
  ].filter(({ items }) => items.length > 0);
}
