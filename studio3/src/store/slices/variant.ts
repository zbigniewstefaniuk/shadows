/* Variant slice: switching the film variant loads that variant's project with a fresh history. */
import { ensureKeyIds } from '../helpers.ts';
import { loadProject, rememberVariant } from '../persistence.ts';
import type { StudioSlice, VariantSlice } from '../types.ts';

export const variantSlice: StudioSlice<VariantSlice> = set => ({
  setVariantProject(v, mediaIds) {
    const { p } = loadProject(v, mediaIds);
    ensureKeyIds(p);
    set({ project: p, past: [], future: [], selection: { kind: 'clip', id: p.clips[0].id } });
    rememberVariant(v);
  },
});
