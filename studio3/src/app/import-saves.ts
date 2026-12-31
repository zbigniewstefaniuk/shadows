import {
  BROWSER_LABELS,
  BROWSER_SAVE_SOURCE,
  IMPORT_HASH_LENGTH,
  LEGACY_FILMS,
  LEGACY_FILM_SONG_ID,
  LEGACY_STORAGE,
  UNKNOWN_BROWSER_LABEL,
} from '../constants.ts';
import { fromV2, sanitize } from '../model/project.ts';
import { freeName } from '../model/project-list.ts';
import { sampleProject } from '../model/sample-project.ts';
import type { Section, SongMap } from '../model/song.ts';
import type { MediaItem, Project, ProjectMeta } from '../model/types.ts';
import { createProject, type ProjectList } from '../server/projects.ts';

type LegacyFilm = keyof typeof LEGACY_FILMS;
const isLegacyFilm = (id: string): id is LegacyFilm => Object.hasOwn(LEGACY_FILMS, id);

const legacyMeta = (film: LegacyFilm): ProjectMeta => ({
  ...LEGACY_FILMS[film],
  id: '',
  songId: LEGACY_FILM_SONG_ID,
});

interface BrowserSave {
  key: string;
  raw: string;
  film: LegacyFilm;
  songId: string | null;
  studio2: boolean;
}
type SectionsOf = (songId: string) => Promise<readonly Section[] | null>;

function browserSave(key: string): BrowserSave | null {
  const raw = localStorage.getItem(key);
  if (raw === null) return null;
  if (key.startsWith(LEGACY_STORAGE.v2Prefix)) {
    const film = key.slice(LEGACY_STORAGE.v2Prefix.length);
    return isLegacyFilm(film) ? { key, raw, film, songId: null, studio2: true } : null;
  }
  if (!key.startsWith(LEGACY_STORAGE.projectPrefix)) return null;
  const rest = key.slice(LEGACY_STORAGE.projectPrefix.length);
  const at = rest.indexOf(LEGACY_STORAGE.songSeparator);
  const film = at < 0 ? rest : rest.slice(0, at);
  const songId = at < 0 ? null : rest.slice(at + 1);
  return isLegacyFilm(film) && songId !== '' ? { key, raw, film, songId, studio2: false } : null;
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
  return BROWSER_SAVE_SOURCE + hex.slice(0, IMPORT_HASH_LENGTH);
}
const browserLabel = () =>
  BROWSER_LABELS.find(browser => navigator.userAgent.includes(browser.mark))?.label ?? UNKNOWN_BROWSER_LABEL;

function parsed(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function projectOfSave(
  save: BrowserSave,
  meta: ProjectMeta,
  media: readonly MediaItem[],
  sectionsOf: SectionsOf,
) {
  const data = parsed(save.raw);
  if (!save.studio2) return typeof data === 'object' && data ? sanitize({ ...data, meta }, media) : null;
  const sections = await sectionsOf(meta.songId);
  const rebuilt = sections && fromV2(data, meta, sections);
  return rebuilt && sanitize(rebuilt, media);
}

function fileProject(data: object, media: readonly MediaItem[]): Project | null {
  if ('meta' in data) return sanitize(data, media);
  const variant = 'variant' in data && typeof data.variant === 'string' ? data.variant : '';
  return sanitize({ ...data, meta: legacyMeta(isLegacyFilm(variant) ? variant : 'wyhi') }, media);
}

function projectFromFile(data: unknown, media: readonly MediaItem[], taken: ReadonlySet<string>): Project | null {
  const project = typeof data === 'object' && data !== null ? fileProject(data, media) : null;
  return project && { ...project, meta: { ...project.meta, name: freeName([project.meta.name], taken) } };
}

export async function importProjectFile(file: File, media: readonly MediaItem[], names: string[]): Promise<string> {
  const project = projectFromFile(parsed(await file.text()), media, new Set(names));
  if (!project) throw new Error(`${file.name} is damaged, or it is not a studio project`);
  return createProject(project, []);
}

export async function importBrowserSaves(
  list: ProjectList,
  songs: SongMap[],
  media: readonly MediaItem[],
  sectionsOf: SectionsOf,
): Promise<string[]> {
  const imported = new Set(list.imported);
  const taken = new Set(list.projects.map(project => project.name));
  const names: string[] = [];
  for (const save of browserSaves()) {
    const source = await saveSource(save);
    if (imported.has(source)) continue;
    const film = legacyMeta(save.film);
    const songId = save.songId ?? film.songId;
    const songName = songs.find(song => song.id === songId)?.name ?? songId;
    const base = [film.name, songId === film.songId ? '' : songName, save.studio2 ? 'studio 2' : '']
      .filter(Boolean)
      .join(' · ');
    const name = freeName([base, `${base} · ${browserLabel()}`], taken);
    const project = await projectOfSave(save, { ...film, name, songId }, media, sectionsOf);
    if (!project) continue;
    await createProject(project, [source]);
    taken.add(name);
    names.push(name);
  }
  if (list.projects.length === 0 && names.length === 0) await createProject(sampleProject(), []);
  return names;
}
