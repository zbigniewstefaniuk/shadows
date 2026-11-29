/* Params slice: reading and writing parameters (scene, emitter, clip), keyed or not. */
import { evalKeys } from '../../model/ease.ts';
import { paramSpec } from '../../model/project.ts';
import { tBar } from '../../model/song.ts';
import { byT, emitterPath, fieldsOf, loaded, newKey } from '../helpers.ts';
import type { ParamsSlice, StudioSlice } from '../types.ts';

/* ---------- parameters (scene, emitter, clip) with keyframes ---------- */
export const paramsSlice: StudioSlice<ParamsSlice> = (set, get) => ({
  valueAt(path, tSec) {
    const p = loaded(get().project),
      keys = p.anim[path];
    if (keys && keys.length) return evalKeys(keys, tBar(tSec));
    if (path.startsWith('em:')) {
      const { id, k } = emitterPath(path),
        e = p.emitters.find(x => x.id === id);
      return e ? fieldsOf(e)[k] : 0;
    }
    return p.scene[path];
  },
  setParam(path, value, tSec, tag) {
    const spec = paramSpec(path);
    get().edit(
      p => {
        const keys = p.anim[path];
        if (keys && keys.length && spec && spec.anim && typeof value === 'number') {
          // animated: set (or add) the key at the playhead, like After Effects
          const tb = tBar(tSec),
            i = keys.findIndex(k => Math.abs(k.t - tb) < 1e-3);
          if (i >= 0) keys[i].v = value;
          else {
            keys.push(newKey(tb, value));
            keys.sort(byT);
          }
        } else if (path.startsWith('em:')) {
          const { id, k } = emitterPath(path),
            e = p.emitters.find(x => x.id === id);
          if (e) fieldsOf(e)[k] = value;
        } else p.scene[path] = value;
      },
      tag || 'param:' + path,
    );
  },
  toggleKey(path, tSec) {
    const spec = paramSpec(path);
    if (!spec || !spec.anim) return; // only animatable parameters take keyframes
    const cur = Number(get().valueAt(path, tSec));
    get().edit(p => {
      const tb = tBar(tSec),
        keys = p.anim[path] || (p.anim[path] = []),
        i = keys.findIndex(k => Math.abs(k.t - tb) < 1e-3);
      if (i >= 0) keys.splice(i, 1);
      else {
        keys.push(newKey(tb, cur));
        keys.sort(byT);
      }
      if (!keys.length) delete p.anim[path];
    });
    set({ focusParam: path });
  },
  clearKeys(path, tSec) {
    const v = get().valueAt(path, tSec);
    get().edit(p => {
      delete p.anim[path];
      if (path.startsWith('em:')) {
        const { id, k } = emitterPath(path),
          e = p.emitters.find(x => x.id === id);
        if (e) fieldsOf(e)[k] = v;
      } else p.scene[path] = v;
    });
  },
});
