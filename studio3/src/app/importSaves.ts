import {
  BROWSER_LABELS,
  IMPORT_HASH_LENGTH,
  IMPORT_SOURCE,
  LEGACY_STORAGE,
  UNKNOWN_BROWSER_LABEL,
} from '../constants.ts';
import { FILM_IDS, filmProject, filmSongId, isFilmId, type FilmId } from '../model/films.ts';
import { fromV2, sanitize } from '../model/project.ts';
import type { Section, SongMap } from '../model/song.ts';
import type { Project } from '../model/types.ts';
import { createProject, fetchProjects, type ProjectList } from '../store/persistence.ts';

interface BrowserSave {
  key: string;
  raw: string;
  film: FilmId;
  songId: string | null;
  studio2: boolean;
}
interface ImportResult {
  names: string[];
  openFirst: string | null;
}
type SectionsOf = (songId: string) => Promise<readonly Section[] | null>;

function browserSave(key: string): BrowserSave | null {
  const raw = localStorage.getItem(key);
  if (raw === null) return null;
  if (key.startsWith(LEGACY_STORAGE.v2Prefix)) {
    const film = key.slice(LEGACY_STORAGE.v2Prefix.length);
    return isFilmId(film) ? { key, raw, film, songId: null, studio2: true } : null;
  }
  if (!key.startsWith(LEGACY_STORAGE.projectPrefix)) return null;
  const rest = key.slice(LEGACY_STORAGE.projectPrefix.length);
  const at = rest.indexOf(LEGACY_STORAGE.songSeparator);
  const film = at < 0 ? rest : rest.slice(0, at);
  const songId = at < 0 ? null : rest.slice(at + 1);
  return isFilmId(film) && songId !== '' ? { key, raw, film, songId, studio2: false } : null;
}

const browserSaves = () =>
  Object.keys(localStorage)
    .sort()
    .map(browserSave)
    .filter(save => save !== null);

async function saveSource(save: BrowserSave): Promise<string> {
  const bytes = new TextEncoder().encode(`${save.key}\n${save.raw}`);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const hex = [...digest].map(byte => byte.toString(16).padStart(2, '0')).join('');
  return IMPORT_SOURCE.browser + hex.slice(0, IMPORT_HASH_LENGTH);
}
const filmSource = (film: FilmId) => IMPORT_SOURCE.film + film;
const browserLabel = () =>
  BROWSER_LABELS.find(browser => navigator.userAgent.includes(browser.mark))?.label ?? UNKNOWN_BROWSER_LABEL;

function freeName(names: string[], taken: ReadonlySet<string>): string {
  const free = names.find(name => !taken.has(name));
  if (free) return free;
  const last = names[names.length - 1];
  let n = 2;
  while (taken.has(`${last} ${n}`)) n++;
  return `${last} ${n}`;
}

function parsed(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function projectOfSave(save: BrowserSave, film: Project, mediaIds: string[], sectionsOf: SectionsOf) {
  const data = parsed(save.raw);
  if (!save.studio2) return typeof data === 'object' && data ? sanitize({ ...data, meta: film.meta }, mediaIds) : null;
  const sections = await sectionsOf(film.meta.songId);
  const rebuilt = sections && fromV2(data, film, sections);
  return rebuilt && sanitize(rebuilt, mediaIds);
}

function fileProject(data: object, mediaIds: string[]): Project | null {
  if ('meta' in data) return sanitize(data, mediaIds);
  const variant = 'variant' in data && typeof data.variant === 'string' ? data.variant : '';
  const film = filmProject(isFilmId(variant) ? variant : FILM_IDS[0], mediaIds);
  return sanitize({ ...data, meta: film.meta }, mediaIds);
}

function projectFromFile(data: unknown, mediaIds: string[], taken: ReadonlySet<string>): Project | null {
  const project = typeof data === 'object' && data !== null ? fileProject(data, mediaIds) : null;
  return project && { ...project, meta: { ...project.meta, name: freeName([project.meta.name], taken) } };
}

export async function importProjectFile(file: File, mediaIds: string[]): Promise<string> {
  const { projects } = await fetchProjects();
  const taken = new Set(projects.map(entry => entry.name));
  const project = projectFromFile(JSON.parse(await file.text()), mediaIds, taken);
  if (!project) throw new Error(`${file.name} is not a studio v3 project`);
  return createProject(project, []);
}

function legacyOpen(): { key: string; film: FilmId } {
  const remembered = localStorage.getItem(LEGACY_STORAGE.variantKey) ?? '';
  const film = isFilmId(remembered) ? remembered : FILM_IDS[0];
  const songId = localStorage.getItem(LEGACY_STORAGE.songKey);
  const ownSong = !songId || songId === filmSongId(film);
  return { key: LEGACY_STORAGE.projectPrefix + film + (ownSong ? '' : LEGACY_STORAGE.songSeparator + songId), film };
}

export async function importBrowserSaves(
  list: ProjectList,
  songs: SongMap[],
  mediaIds: string[],
  sectionsOf: SectionsOf,
): Promise<ImportResult> {
  const imported = new Set(list.imported);
  const taken = new Set(list.projects.map(project => project.name));
  const names: string[] = [];
  const created = new Map<string, string>();
  const add = async (project: Project, sources: string[]) => {
    const id = await createProject(project, sources);
    for (const source of sources) imported.add(source);
    taken.add(project.meta.name);
    return id;
  };
  for (const save of browserSaves()) {
    const source = await saveSource(save);
    if (imported.has(source)) continue;
    const film = filmProject(save.film, mediaIds);
    const songId = save.songId ?? film.meta.songId;
    const ownSong = songId === film.meta.songId;
    const songName = songs.find(song => song.id === songId)?.name ?? songId;
    const base = [film.meta.name, ownSong ? '' : songName, save.studio2 ? 'studio 2' : ''].filter(Boolean).join(' · ');
    const name = freeName([base, `${base} · ${browserLabel()}`], taken);
    const project = await projectOfSave(save, { ...film, meta: { ...film.meta, name, songId } }, mediaIds, sectionsOf);
    if (!project) continue;
    const claimsFilm = ownSong && !imported.has(filmSource(save.film));
    created.set(save.key, await add(project, claimsFilm ? [source, filmSource(save.film)] : [source]));
    names.push(name);
  }
  const nothingLeft = list.projects.length === 0 && created.size === 0;
  for (const id of FILM_IDS) {
    const unseen = !imported.has(filmSource(id));
    if (!unseen && !nothingLeft) continue;
    const film = filmProject(id, mediaIds);
    const name = freeName([film.meta.name], taken);
    created.set(filmSource(id), await add({ ...film, meta: { ...film.meta, name } }, unseen ? [filmSource(id)] : []));
  }
  const open = legacyOpen();
  return { names, openFirst: created.get(open.key) ?? created.get(filmSource(open.film)) ?? null };
}
