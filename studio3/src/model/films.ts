import expertsOnly from './films/experts-only.json';
import whereYourHeartIs from './films/where-your-heart-is.json';
import { sanitize } from './project.ts';
import type { Project } from './types.ts';

const FILMS = { wyhi: whereYourHeartIs, experts: expertsOnly } as const;
export type FilmId = keyof typeof FILMS;
export const FILM_IDS = Object.keys(FILMS) as FilmId[];
export const isFilmId = (id: string): id is FilmId => Object.hasOwn(FILMS, id);
export const filmSongId = (id: FilmId) => FILMS[id].meta.songId;

export function filmProject(id: FilmId, mediaIds: string[]): Project {
  const film = sanitize(FILMS[id], mediaIds);
  if (!film) throw new Error(`the ${id} film data is not a project`);
  return film;
}
