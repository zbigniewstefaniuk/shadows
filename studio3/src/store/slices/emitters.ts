import { EMITTER_LEAD_BARS, EMITTER_NEW_BARS, KEPT_WHEN_RESTYLED } from '../../constants.ts';
import { autoRateSource, EMITTER_PRESETS, textSubject } from '../../model/emitter-presets.ts';
import { uid } from '../../model/project.ts';
import { BAR_END, snapBar, tBar } from '../../model/song.ts';
import type { Emitter } from '../../model/types.ts';
import { clone, emitterKeyPaths, emitterPath, keepBurstInside, loaded } from '../helpers.ts';
import type { EmittersSlice, StudioSlice } from '../types.ts';

export const emittersSlice: StudioSlice<EmittersSlice> = (set, get) => ({
  addEmitter(preset, tSec) {
    const p = loaded(get().project);
    const bar = snapBar(tBar(tSec), 'beat');
    const look = EMITTER_PRESETS[preset](p.meta.accent.hex);
    const isOneBurst = look.mode === 'explode' && look.burstEvery === 0;
    const e: Emitter = {
      ...look,
      rateSource: autoRateSource(look),
      subject: textSubject(p.meta.name.toUpperCase()),
      id: uid('e'),
      enabled: true,
      start: look.mode === 'explode' ? bar - EMITTER_LEAD_BARS : bar,
      end: Math.min(BAR_END, bar + (isOneBurst ? EMITTER_NEW_BARS.burst : EMITTER_NEW_BARS.lasting)),
      burstAt: bar,
    };
    get().edit(q => {
      q.emitters.push(e);
    });
    set({ selection: { kind: 'emitter', id: e.id }, view: { ...get().view, inspector: 'selection' } });
  },
  setEmitter(id, patch, tag) {
    get().edit(p => {
      const e = p.emitters.find(x => x.id === id);
      if (!e) return;
      Object.assign(e, patch);
      keepBurstInside(e);
    }, tag);
  },
  moveEmitter(id, start, tag) {
    get().edit(p => {
      const e = p.emitters.find(x => x.id === id);
      if (!e) return;
      const shift = start - e.start;
      e.start += shift;
      e.end += shift;
      e.burstAt += shift;
      for (const path of emitterKeyPaths(p, id)) for (const key of p.anim[path]) key.t += shift;
    }, tag);
  },
  restyleEmitter(id, preset) {
    get().edit(p => {
      const e = p.emitters.find(x => x.id === id);
      if (!e) return;
      const kept = Object.fromEntries(KEPT_WHEN_RESTYLED.map(key => [key, e[key]]));
      const look = EMITTER_PRESETS[preset](p.meta.accent.hex);
      const rateSource = e.rateSource === 'manual' ? look.rateSource : autoRateSource(look);
      Object.assign(e, look, kept, { rateSource });
      for (const path of emitterKeyPaths(p, id))
        if (!KEPT_WHEN_RESTYLED.some(key => key === emitterPath(path).k)) delete p.anim[path];
      keepBurstInside(e);
    });
  },
  deleteEmitter(id) {
    get().edit(p => {
      p.emitters = p.emitters.filter(x => x.id !== id);
      for (const path of emitterKeyPaths(p, id)) delete p.anim[path];
    });
    set({ selection: { kind: 'clip', id: null } });
  },
  duplicateEmitter(id) {
    const src = loaded(get().project).emitters.find(x => x.id === id);
    if (!src) return;
    const copy: Emitter = { ...clone(src), id: uid('e'), name: src.name + ' copy' };
    get().edit(p => {
      p.emitters.push(copy);
      for (const path of emitterKeyPaths(p, id))
        p.anim[`em:${copy.id}.${emitterPath(path).k}`] = p.anim[path].map(key => ({ ...key, id: uid('k') }));
    });
    set({ selection: { kind: 'emitter', id: copy.id } });
  },
});
