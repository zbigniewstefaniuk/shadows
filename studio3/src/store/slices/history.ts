/* History slice: every project edit, undo/redo, and wholesale project replacement. */
import { produce } from 'immer';
import { ensureKeyIds, loaded } from '../helpers.ts';
import { persist } from '../persistence.ts';
import type { HistorySlice, StudioSlice } from '../types.ts';

/** undo steps kept (plus the one being pushed) */
const HISTORY_LIMIT = 120;
/** edits with the same tag this close together (ms) form one undo step */
const COALESCE_MS = 700;

export const historySlice: StudioSlice<HistorySlice> = (set, get) => {
  const proj = () => loaded(get().project);
  return {
    past: [],
    future: [],
    lastTag: null,
    lastTagAt: 0,

    /* every edit goes through here: undoable, coalesced while dragging a slider (same tag within 700 ms) */
    edit(fn, tag = null) {
      /* Immer: only the branches an edit touches get new identities, so components and canvases that
         depend on untouched parts (other clips, other keyframe tracks, emitters) don't re-render */
      const state = get(),
        cur = proj(),
        now = performance.now(),
        next = produce(cur, draft => {
          fn(draft);
          ensureKeyIds(draft);
        });
      if (next === cur) return;
      const coalesce = tag && tag === state.lastTag && now - state.lastTagAt < COALESCE_MS;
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
    replace(p, keepHistory = true) {
      const state = get();
      ensureKeyIds(p);
      set({
        project: p,
        past: keepHistory && state.project ? [...state.past, state.project] : [],
        future: [],
        selection: { kind: 'clip', id: p.clips[0].id },
      });
      persist(p);
    },
  };
};
