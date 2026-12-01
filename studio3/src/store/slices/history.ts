import { produce } from 'immer';
import { ensureKeyIds, loaded } from '../helpers.ts';
import { persist } from '../persistence.ts';
import type { HistorySlice, StudioSlice } from '../types.ts';
import { HISTORY_COALESCE_MS, HISTORY_LIMIT } from '../../constants.ts';

export const historySlice: StudioSlice<HistorySlice> = (set, get) => {
  const proj = () => loaded(get().project);
  const showSaveError = (error: string) => set({ error });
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
        ensureKeyIds(draft);
      });
      if (next === cur) return;
      const coalesce = tag && tag === state.lastTag && now - state.lastTagAt < HISTORY_COALESCE_MS;
      set({
        project: next,
        past: coalesce ? state.past : [...state.past.slice(-HISTORY_LIMIT), cur],
        future: [],
        lastTag: tag,
        lastTagAt: now,
      });
      persist(next, showSaveError);
    },
    undo() {
      const state = get();
      if (!state.past.length) return;
      const p = state.past[state.past.length - 1];
      set({ project: p, past: state.past.slice(0, -1), future: [proj(), ...state.future], lastTag: null });
      persist(p, showSaveError);
    },
    redo() {
      const state = get();
      if (!state.future.length) return;
      const p = state.future[0];
      set({ project: p, future: state.future.slice(1), past: [...state.past, proj()], lastTag: null });
      persist(p, showSaveError);
    },
    replace(p, keepHistory = true) {
      const state = get();
      ensureKeyIds(p);
      set({
        project: p,
        past: keepHistory && state.project ? [...state.past, state.project] : [],
        future: [],
        selection: { kind: 'clip', id: p.clips[0].id },
      });
      persist(p, showSaveError);
    },
  };
};
