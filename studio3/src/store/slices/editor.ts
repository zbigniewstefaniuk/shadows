import { ensureKeyIds } from '../helpers.ts';
import { TIMELINE_HEIGHT } from '../../constants.ts';
import { firstLoadOfSession } from '../persistence.ts';
import { rememberedLayout } from '../viewMemory.ts';
import type { EditorSlice, StudioSlice } from '../types.ts';

export const editorSlice: StudioSlice<EditorSlice> = set => ({
  screen: { kind: firstLoadOfSession ? 'projects' : 'editor' },
  project: null,
  media: [],
  songs: [],
  importing: { state: 'idle' },
  unreadable: {},
  jobs: {},
  status: '',
  error: '',
  save: { state: 'saved' },
  selection: { kind: 'clip', id: null },
  focusParam: 'motion.rotY',
  view: {
    quality: 1,
    inspector: 'selection',
    library: 'media',
    pxPerBar: 0,
    snap: 'beat',
    tool: 'select',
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
  init(project, media, songs, place) {
    set(({ view }) => ({
      project: ensureKeyIds(project),
      media,
      songs,
      past: [],
      future: [],
      selection: place.selection,
      view: { ...view, ...place.view },
    }));
  },
  setScreen: screen => set({ screen }),
  setSongs: songs => set({ songs }),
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
  setMedia: media => set({ media }),
  setJobs: jobs => set({ jobs }),

  select: (kind, id) => set({ selection: { kind, id } }),
  setFocusParam: path => set({ focusParam: path }),
});
