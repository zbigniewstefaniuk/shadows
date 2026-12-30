import { evalKeys } from '../../model/ease.ts';
import { paramSpec } from '../../model/project.ts';
import { tBar } from '../../model/song.ts';
import { byT, emitterPath, fieldsOf, keepBurstInside, loaded, newKey } from '../helpers.ts';
import type { ParamsSlice, StudioSlice } from '../types.ts';

export const paramsSlice: StudioSlice<ParamsSlice> = (set, get) => ({
  valueAt(path, tSec) {
    const p = loaded(get().project);
    const keys = p.anim[path];
    if (keys && keys.length) return evalKeys(keys, tBar(tSec));
    if (path.startsWith('em:')) {
      const { id, k } = emitterPath(path);
      const e = p.emitters.find(x => x.id === id);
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
          const tb = tBar(tSec);
          const i = keys.findIndex(k => Math.abs(k.t - tb) < 1e-3);
          if (i >= 0) keys[i].v = value;
          else {
            keys.push(newKey(tb, value));
            keys.sort(byT);
          }
        } else if (path.startsWith('em:')) {
          const { id, k } = emitterPath(path);
          const e = p.emitters.find(x => x.id === id);
          if (!e) return;
          fieldsOf(e)[k] = value;
          keepBurstInside(e);
        } else p.scene[path] = value;
      },
      tag || 'param:' + path,
    );
  },
  toggleKey(path, tSec) {
    const spec = paramSpec(path);
    if (!spec || !spec.anim) return;
    const cur = Number(get().valueAt(path, tSec));
    get().edit(p => {
      const tb = tBar(tSec);
      const keys = p.anim[path] || (p.anim[path] = []);
      const i = keys.findIndex(k => Math.abs(k.t - tb) < 1e-3);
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
        const { id, k } = emitterPath(path);
        const e = p.emitters.find(x => x.id === id);
        if (e) fieldsOf(e)[k] = v;
      } else p.scene[path] = v;
    });
  },
  setFallOff(patch, tag) {
    get().edit(p => {
      Object.assign(p.fallOff, patch);
    }, tag ?? 'fallOff');
  },
});
