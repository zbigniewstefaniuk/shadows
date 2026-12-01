import { SONG_STORAGE_KEY, STORAGE_PREFIX, VARIANT_SONG_ID, VARIANT_STORAGE_KEY } from '../constants.ts';
import { defaultProject, fromV2, sanitize } from '../model/project.ts';
import { SONG } from '../model/song.ts';
import type { Project, Variant } from '../model/types.ts';

const storageKey = (name: string) => STORAGE_PREFIX + name;
const projectKey = (variant: Variant) => storageKey(SONG.id === VARIANT_SONG_ID ? variant : `${variant}@${SONG.id}`);
export const rememberedSong = () => localStorage.getItem(SONG_STORAGE_KEY) || VARIANT_SONG_ID;
export const rememberSong = (id: string) => localStorage.setItem(SONG_STORAGE_KEY, id);
const v2StorageKey = (variant: Variant) => 'wyhi-studio2-' + variant;

export function loadProject(variant: Variant, mediaIds: string[]): { p: Project; from: 'saved' | 'v2' | 'preset' } {
  try {
    const p = sanitize(JSON.parse(localStorage.getItem(projectKey(variant)) || 'null'), mediaIds);
    if (p) return { p, from: 'saved' };
  } catch {}
  try {
    if (SONG.id !== VARIANT_SONG_ID) throw new Error("v2 edits belong to the film's own song");
    const v2: unknown = JSON.parse(localStorage.getItem(v2StorageKey(variant)) || 'null');
    const p = v2 ? fromV2(v2) : null;
    if (p) return { p: sanitize(p, mediaIds) || p, from: 'v2' };
  } catch {}
  return { p: defaultProject(variant), from: 'preset' };
}

export const rememberVariant = (variant: Variant) => localStorage.setItem(VARIANT_STORAGE_KEY, variant);

let saveTimer = 0;
export const persist = (p: Project) => {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    localStorage.setItem(projectKey(p.variant), JSON.stringify(p));
    rememberVariant(p.variant);
  }, 250);
};
