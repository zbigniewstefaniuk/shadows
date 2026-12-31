import type { ProjectMeta } from './types.ts';

export type ProjectOrder = 'saved' | 'name' | 'song';
interface Listed extends ProjectMeta {
  saved: number;
}
interface Arrangement {
  query: string;
  order: ProjectOrder;
  songName: (songId: string) => string;
}

const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Mark}/gu, '')
    .toLowerCase();

export function matchesQuery({ text, query }: { text: string; query: string }): boolean {
  const searched = plain(text);
  return plain(query)
    .split(/\s+/)
    .every(word => searched.includes(word));
}

export function arrangeProjects<Entry extends Listed>(
  projects: Entry[],
  { query, order, songName }: Arrangement,
): Entry[] {
  const byName = (a: Entry, b: Entry) => a.name.localeCompare(b.name);
  const orders: Record<ProjectOrder, (a: Entry, b: Entry) => number> = {
    saved: (a, b) => b.saved - a.saved,
    name: byName,
    song: (a, b) => songName(a.songId).localeCompare(songName(b.songId)) || byName(a, b),
  };
  return projects
    .filter(project => matchesQuery({ text: `${project.name} ${songName(project.songId)}`, query }))
    .sort(orders[order]);
}

export function freeName(names: string[], taken: ReadonlySet<string>): string {
  const free = names.find(name => !taken.has(name));
  if (free) return free;
  const last = names[names.length - 1];
  let n = 2;
  while (taken.has(`${last} ${n}`)) n++;
  return `${last} ${n}`;
}
