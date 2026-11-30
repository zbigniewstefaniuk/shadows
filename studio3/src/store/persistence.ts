/* Saving and loading projects in localStorage (one per variant and song), plus the v2 studio import. */
import { defaultProject, fromV2, sanitize } from '../model/project.ts';
import { SONG, WYHI_SONG } from '../model/song.ts';
import type { Project, Variant } from '../model/types.ts';

const storageKey = (name: string) => 'wyhi-studio3-' + name;
/** a variant's edit for the loaded song; the film's own song keeps the key it always had */
const projectKey = (variant: Variant) => storageKey(SONG.id === WYHI_SONG.id ? variant : `${variant}@${SONG.id}`);
/** the variant the studio last had open */
const VARIANT_KEY = storageKey('variant');
/** the song the studio last had open */
const SONG_KEY = storageKey('song');
export const rememberedSong = () => localStorage.getItem(SONG_KEY) || WYHI_SONG.id;
export const rememberSong = (id: string) => localStorage.setItem(SONG_KEY, id);
/** projects saved by the previous studio (v2) */
const v2StorageKey = (variant: Variant) => 'wyhi-studio2-' + variant;

export function loadProject(variant: Variant, mediaIds: string[]): { p: Project; from: 'saved' | 'v2' | 'preset' } {
  try {
    const p = sanitize(JSON.parse(localStorage.getItem(projectKey(variant)) || 'null'), mediaIds);
    if (p) return { p, from: 'saved' };
  } catch {
    /* fall through */
  }
  try {
    if (SONG.id !== WYHI_SONG.id) throw new Error("v2 edits belong to the film's own song");
    const v2: unknown = JSON.parse(localStorage.getItem(v2StorageKey(variant)) || 'null');
    const p = v2 ? fromV2(v2) : null;
    if (p) return { p: sanitize(p, mediaIds) || p, from: 'v2' };
  } catch {
    /* fall through */
  }
  return { p: defaultProject(variant), from: 'preset' };
}

export const rememberVariant = (variant: Variant) => localStorage.setItem(VARIANT_KEY, variant);

let saveTimer = 0;
/** save the project (and remember its variant) once edits pause for 250 ms */
export const persist = (p: Project) => {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    localStorage.setItem(projectKey(p.variant), JSON.stringify(p));
    rememberVariant(p.variant);
  }, 250);
};
