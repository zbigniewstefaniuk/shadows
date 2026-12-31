import { ensureKeyIds } from '../helpers.ts';
import { TIMELINE_HEIGHT } from '../../constants.ts';
import { rememberedLayout } from '../view-memory.ts';
import { scopeOf } from '../../model/param-path.ts';
import type { EditorSlice, StudioSlice } from '../types.ts';

export const editorSlice: StudioSlice<EditorSlice> = (set, get) => ({
  opening: 0,
  project: null,
  importing: { state: 'idle' },
  unreadable: {},
  status: '',
  error: '',
  save: { state: 'saved' },
  selection: { kind: 'clip', id: null },
  focusParam: 'motion.rotY',
  view: {
    quality: 1,
    inspector: 'selection',
    library: 'media',
    mediaKind: 'all',
    mediaOrder: 'used',
    picking: null,
    tidying: false,
    filmView: 'timeline',
    pxPerBar: 0,
    snap: 'beat',
    tool: 'select',
    keying: 'manual',
    hearing: 'song',
    sceneSettings: 'all',
    graphLane: 'folded',
    airLane: 'folded',
    showLibrary: true,
    showInspector: true,
    tlh: TIMELINE_HEIGHT.initial,
    projectOrder: 'saved',
    ...rememberedLayout(),
  },
  drag: null,

  setDrag: d => set({ drag: d }),
  open(project, place) {
    set(({ view, opening }) => ({
      opening: opening + 1,
      project: ensureKeyIds(project),
      past: [],
      future: [],
      selection: place.selection,
      view: { ...view, ...place.view, picking: null, tidying: false },
    }));
  },
  close: () => set({ project: null, past: [], future: [] }),
  setImporting: importing => set({ importing }),
  setUnreadable(subject, reason) {
    set(state => {
      const { [subject]: _known, ...unreadable } = state.unreadable;
      return { unreadable: reason === null ? unreadable : { ...unreadable, [subject]: reason } };
    });
  },
  setStatus: s => set({ status: s }),
  setError: e => set({ error: e }),
  setView: patch => set(s => ({ view: { ...s.view, ...patch } })),

  select: (kind, id) => set({ selection: { kind, id } }),
  setFocusParam(path) {
    const scope = scopeOf(path);
    const { selection } = get();
    const isSelected = selection.kind === 'clip' && scope.kind === 'clip' && selection.id === scope.id;
    if (scope.kind !== 'clip' || isSelected) set({ focusParam: path });
    else set({ focusParam: path, selection: { kind: 'clip', id: scope.id } });
  },
});
