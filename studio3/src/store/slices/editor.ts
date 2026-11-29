/* Editor slice: the loaded project, status line, view settings, media, render jobs and selection. */
import { ensureKeyIds } from '../helpers.ts';
import type { EditorSlice, StudioSlice } from '../types.ts';

export const editorSlice: StudioSlice<EditorSlice> = set => ({
  project: null,
  media: [],
  jobs: {},
  status: '',
  error: '',
  selection: { kind: 'clip', id: null },
  focusParam: 'motion.rotY',
  view: {
    quality: 1, // 131k particles in the preview
    inspector: 'selection',
    library: 'media',
    pxPerBar: 0,
    snap: 'beat',
    showLibrary: true,
    showInspector: true,
  },
  drag: null,

  setDrag: d => set({ drag: d }),
  init(project, media) {
    set({
      project: ensureKeyIds(project),
      media,
      past: [],
      future: [],
      selection: { kind: 'clip', id: project.clips[0].id },
    });
  },
  setStatus: s => set({ status: s }),
  setError: e => set({ error: e }),
  setView: patch => set(s => ({ view: { ...s.view, ...patch } })),
  setMedia: media => set({ media }),
  setJobs: jobs => set({ jobs }),

  select: (kind, id) => set({ selection: { kind, id } }),
  setFocusParam: path => set({ focusParam: path }),
});
