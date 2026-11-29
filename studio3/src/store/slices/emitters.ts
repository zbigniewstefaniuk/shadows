/* Emitters slice: add, edit, delete and duplicate particle emitters. */
import { EMITTER_PRESETS, uid } from '../../model/project.ts';
import { BAR_END, snapBar, tBar } from '../../model/song.ts';
import type { Emitter } from '../../model/types.ts';
import { clone, loaded } from '../helpers.ts';
import type { EmittersSlice, StudioSlice } from '../types.ts';

/* ---------- emitters ---------- */
export const emittersSlice: StudioSlice<EmittersSlice> = (set, get) => ({
  addEmitter(preset, tSec) {
    const p = loaded(get().project),
      bar = snapBar(tBar(tSec), 'beat'),
      e: Emitter = {
        ...EMITTER_PRESETS[preset](p.variant),
        id: uid('e'),
        enabled: true,
        start: bar,
        end: Math.min(BAR_END, bar + 8),
      };
    if (e.mode === 'explode') {
      e.burstAt = bar;
      e.start = bar - 0.25;
      e.end = bar + 2;
    }
    get().edit(q => {
      q.emitters.push(e);
    });
    set({ selection: { kind: 'emitter', id: e.id }, view: { ...get().view, inspector: 'selection' } });
  },
  setEmitter(id, patch, tag) {
    get().edit(p => {
      const e = p.emitters.find(x => x.id === id);
      if (e) Object.assign(e, patch);
    }, tag);
  },
  deleteEmitter(id) {
    get().edit(p => {
      p.emitters = p.emitters.filter(x => x.id !== id);
      for (const k of Object.keys(p.anim)) if (k.startsWith('em:' + id + '.')) delete p.anim[k];
    });
    set({ selection: { kind: 'clip', id: null } });
  },
  duplicateEmitter(id) {
    const src = loaded(get().project).emitters.find(x => x.id === id);
    if (!src) return;
    const copy: Emitter = { ...clone(src), id: uid('e'), name: src.name + ' copy' };
    get().edit(p => {
      p.emitters.push(copy);
    });
    set({ selection: { kind: 'emitter', id: copy.id } });
  },
});
