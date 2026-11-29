/* Motion presets slice: one-click camera moves written as eased keys across a clip. */
import { evalKeys } from '../../model/ease.ts';
import { byT, loaded, newKey } from '../helpers.ts';
import type { MotionPresetsSlice, StudioSlice } from '../types.ts';

/** the motion parameters a 'reset' clears within the clip */
const MOTION_PARAMS = [
  'motion.rotY',
  'motion.rotX',
  'motion.rotZ',
  'motion.posX',
  'motion.posY',
  'motion.posZ',
  'motion.scale',
];

/* ---------- motion presets for a clip (writes eased keys across the clip) ---------- */
export const motionPresetsSlice: StudioSlice<MotionPresetsSlice> = (set, get) => ({
  applyMotionPreset(clipId, kind) {
    const c = loaded(get().project).clips.find(x => x.id === clipId);
    if (!c) return;
    const a = c.start,
      b = c.end,
      mid = (a + b) / 2;
    get().edit(q => {
      /** replace the keys of a parameter within the clip */
      const put = (path: string, keys: [t: number, v: number, o?: number, i?: number][]) => {
        const old = (q.anim[path] || []).filter(k => k.t < a - 1e-3 || k.t > b + 1e-3);
        q.anim[path] = [...old, ...keys.map(([t, v, o = 0.5, i = 0.5]) => newKey(t, v, o, i))].sort(byT);
      };
      /** the parameter's value where the clip starts */
      const base = (path: string): number => {
        const keys = q.anim[path];
        return keys && keys.length ? evalKeys(keys, a) : Number(q.scene[path] ?? 0);
      };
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
        for (const k of MOTION_PARAMS) {
          const keys = q.anim[k];
          if (keys) {
            q.anim[k] = keys.filter(x => x.t < a - 1e-3 || x.t > b + 1e-3);
            if (!q.anim[k].length) delete q.anim[k];
          }
        }
    }, null);
    set({ focusParam: kind === 'tilt' ? 'motion.rotX' : kind === 'push' ? 'motion.posZ' : 'motion.rotY' });
  },
});
