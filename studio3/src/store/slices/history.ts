import { produce } from 'immer';
import { withStandIns } from '../../model/media-ids.ts';
import type { Project } from '../../model/types.ts';
import { ensureKeyIds, loaded } from '../helpers.ts';
import { persist } from '../persistence.ts';
import type { HistorySlice, StudioSlice } from '../types.ts';
import { HISTORY_COALESCE_MS, HISTORY_LIMIT } from '../../constants.ts';

export const historySlice: StudioSlice<HistorySlice> = (set, get) => {
  const proj = () => loaded(get().project);
  return {
    past: [],
    future: [],
    lastTag: null,
    lastTagAt: 0,

    edit(fn, tag = null) {
      const state = get();
      const cur = proj();
      const now = performance.now();
      const next = produce(cur, draft => {
        fn(draft);
      });
      if (next === cur) return;
      if (next.anim !== cur.anim) ensureKeyIds(next);
      const stillDragging = state.drag !== null || now - state.lastTagAt < HISTORY_COALESCE_MS;
      const coalesce = tag && tag === state.lastTag && stillDragging;
      set({
        project: next,
        past: coalesce ? state.past : [...state.past.slice(-HISTORY_LIMIT), cur],
        future: [],
        lastTag: tag,
        lastTagAt: now,
      });
      persist(next);
    },
    undo() {
      const state = get();
      if (!state.past.length) return;
      const p = state.past[state.past.length - 1];
      set({ project: p, past: state.past.slice(0, -1), future: [proj(), ...state.future], lastTag: null });
      persist(p);
    },
    redo() {
      const state = get();
      if (!state.future.length) return;
      const p = state.future[0];
      set({ project: p, future: state.future.slice(1), past: [...state.past, proj()], lastTag: null });
      persist(p);
    },
    followMedia(standIns) {
      const { project, past, future } = get();
      if (!project) return;
      const next = withStandIns(project, standIns);
      const inHistory = (projects: Project[]) => projects.map(former => withStandIns(former, standIns));
      set({ project: next, past: inHistory(past), future: inHistory(future) });
      if (next !== project) persist(next);
    },
  };
};
