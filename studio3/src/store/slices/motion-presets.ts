import { findClip } from '../../model/layers.ts';
import { motionPath } from '../../model/own-settings.ts';
import { clipPath } from '../../model/param-path.ts';
import { MOTION_PARAMS } from '../../model/project.ts';
import { byT, loaded, newKey } from '../helpers.ts';
import { settingAt } from '../setting-values.ts';
import type { MotionPresetsSlice, StudioSlice } from '../types.ts';

export const motionPresetsSlice: StudioSlice<MotionPresetsSlice> = (set, get) => ({
  applyMotionPreset(clipId, kind) {
    const c = findClip(loaded(get().project), clipId);
    if (!c) return;
    const a = c.start;
    const b = c.end;
    const mid = (a + b) / 2;
    get().edit(q => {
      const put = (setting: string, keys: [t: number, v: number, o?: number, i?: number][]) => {
        const path = motionPath(q, c, setting);
        const old = (q.anim[path] || []).filter(k => k.t < a - 1e-3 || k.t > b + 1e-3);
        q.anim[path] = [...old, ...keys.map(([t, v, o = 0.5, i = 0.5]) => newKey(t, v, o, i))].sort(byT);
      };
      const base = (setting: string) => Number(settingAt(q, motionPath(q, c, setting), a));
      const r0 = base('motion.rotY');
      if (kind === 'spin-left')
        put('motion.rotY', [
          [a, r0, 0.7, 0.3],
          [b, r0 - 360, 0.3, 0.7],
        ]);
      if (kind === 'spin-right')
        put('motion.rotY', [
          [a, r0, 0.7, 0.3],
          [b, r0 + 360, 0.3, 0.7],
        ]);
      if (kind === 'whip')
        put('motion.rotY', [
          [a, r0, 0.9, 0.05],
          [a + (b - a) * 0.35, r0 - 540, 0.05, 0.8],
          [b, r0 - 560],
        ]);
      if (kind === 'swing')
        put('motion.rotY', [
          [a, r0 - 35],
          [mid, r0 + 35],
          [b, r0 - 35],
        ]);
      if (kind === 'tilt')
        put('motion.rotX', [
          [a, 0],
          [mid, -18],
          [b, 0],
        ]);
      if (kind === 'push')
        put('motion.posZ', [
          [a, base('motion.posZ'), 0.6, 0.2],
          [b, base('motion.posZ') + 1.2, 0.2, 0.7],
        ]);
      if (kind === 'reset')
        for (const { key: k } of MOTION_PARAMS) {
          delete q.anim[clipPath(clipId, k)];
          const shown = findClip(q, clipId);
          if (shown?.ownValues) delete shown.ownValues[k];
          const keys = q.anim[k];
          if (keys) {
            q.anim[k] = keys.filter(x => x.t < a - 1e-3 || x.t > b + 1e-3);
            if (!q.anim[k].length) delete q.anim[k];
          }
        }
    }, null);
    const focused = kind === 'tilt' ? 'motion.rotX' : kind === 'push' ? 'motion.posZ' : 'motion.rotY';
    set({ focusParam: motionPath(loaded(get().project), c, focused) });
  },
});
