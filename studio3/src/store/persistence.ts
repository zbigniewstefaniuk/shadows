/* Saving and loading projects in localStorage (one per variant), plus the v2 studio import. */
import { defaultProject, fromV2, sanitize } from '../model/project.ts';
import type { Project, Variant } from '../model/types.ts';

const storageKey = (name: string) => 'wyhi-studio3-' + name;
/** the variant the studio last had open */
const VARIANT_KEY = storageKey('variant');
/** projects saved by the previous studio (v2) */
const v2StorageKey = (variant: Variant) => 'wyhi-studio2-' + variant;

export function loadProject(variant: Variant, mediaIds: string[]): { p: Project; from: 'saved' | 'v2' | 'preset' } {
  try {
    const p = sanitize(JSON.parse(localStorage.getItem(storageKey(variant)) || 'null'), mediaIds);
    if (p) return { p, from: 'saved' };
  } catch {
    /* fall through */
  }
  try {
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
    localStorage.setItem(storageKey(p.variant), JSON.stringify(p));
    rememberVariant(p.variant);
  }, 250);
};
