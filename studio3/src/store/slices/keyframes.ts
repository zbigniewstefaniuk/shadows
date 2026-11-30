/* Keyframes slice: keys addressed by id (selection, add, drag, ease, delete, copy/paste, navigation). */
import { paramSpec, uid } from '../../model/project.ts';
import { barT, clamp, snapBar, tBar } from '../../model/song.ts';
import type { Key } from '../../model/types.ts';
import { byT, findKey, loaded, newKey } from '../helpers.ts';
import type { KeyframesSlice, StudioSlice, ValueClipboard } from '../types.ts';

/* ---------- keyframes by id: selection, drag, ease, copy/paste ---------- */
export const keyframesSlice: StudioSlice<KeyframesSlice> = (set, get) => {
  const proj = () => loaded(get().project);
  return {
    keyClipboard: null,
    valueClipboard: null,

    copyKeyValue(id) {
      const found = findKey(proj(), id);
      if (!found) return null;
      const copied: ValueClipboard = {
        v: found.k.v,
        o: found.k.o,
        i: found.k.i,
        interp: found.k.interp,
        path: found.path,
      };
      set({ valueClipboard: copied });
      return copied;
    },
    pasteKeyValue(ids, what = 'value') {
      const copied = get().valueClipboard;
      if (!copied || !ids.length) return;
      get().edit(p => {
        for (const id of ids) {
          const found = findKey(p, id);
          if (!found) continue;
          if (what === 'value' || what === 'both') {
            const spec = paramSpec(found.path);
            found.k.v = spec && spec.type === 'num' ? clamp(copied.v, spec.min, spec.max) : copied.v;
          }
          if (what === 'ease' || what === 'both')
            Object.assign(found.k, { o: copied.o, i: copied.i, interp: copied.interp });
        }
      });
    },
    selectKeys(ids, path = null, additive = false) {
      const cur = get().selection;
      let list = ids;
      if (additive && cur.kind === 'key') {
        const selected = new Set(cur.ids);
        for (const id of ids) {
          if (selected.has(id)) selected.delete(id);
          else selected.add(id);
        }
        list = [...selected];
      }
      set({
        selection: list.length
          ? { kind: 'key', ids: list, path: path ?? (cur.kind === 'key' ? cur.path : null) }
          : { kind: 'clip', id: null },
        ...(path ? { focusParam: path } : {}),
      });
    },
    addKeyAt(path, tSec, value = null) {
      const spec = paramSpec(path);
      if (!spec || spec.type !== 'num' || !spec.anim) return null;
      const tb = snapBar(tBar(tSec), get().view.snap),
        v = clamp(value ?? Number(get().valueAt(path, barT(tb))), spec.min, spec.max);
      let id = uid('k');
      get().edit(p => {
        const keys = p.anim[path] || (p.anim[path] = []),
          j = keys.findIndex(k => Math.abs(k.t - tb) < 1e-3);
        if (j >= 0) {
          keys[j].v = v;
          id = keys[j].id;
        } else {
          keys.push({ ...newKey(tb, v), id });
          keys.sort(byT);
        }
      });
      set({ selection: { kind: 'key', ids: [id], path }, focusParam: path });
      return id;
    },
    /* base = keys captured when the drag started; dVal only applies to keys of valPath (the graph's parameter) */
    dragKeys(base, dBar, dVal, valPath, tag, snapMode = null) {
      const snap = snapMode || get().view.snap;
      get().edit(p => {
        for (const b of base) {
          const found = findKey(p, b.id);
          if (!found) continue;
          found.k.t = snapBar(b.t + dBar, snap);
          if (dVal && found.path === valPath) {
            const spec = paramSpec(found.path);
            found.k.v = spec && spec.type === 'num' ? clamp(b.v + dVal, spec.min, spec.max) : b.v + dVal;
          }
        }
        for (const path in p.anim) p.anim[path].sort(byT);
      }, tag);
    },
    stretchKeys(base, anchor, factor, tag) {
      const f = Math.max(0.02, factor);
      get().edit(p => {
        for (const b of base) {
          const found = findKey(p, b.id);
          if (found) found.k.t = anchor + (b.t - anchor) * f;
        }
        for (const path in p.anim) p.anim[path].sort(byT);
      }, tag);
    },
    setKeyFields(id, patch, tag) {
      get().edit(p => {
        const found = findKey(p, id);
        if (!found) return;
        Object.assign(found.k, patch);
        p.anim[found.path].sort(byT);
      }, tag);
    },
    setKeysEase(ids, preset) {
      get().edit(p => {
        for (const id of ids) {
          const found = findKey(p, id);
          if (!found) continue;
          const k = found.k;
          if (preset === 'hold') k.interp = 'hold';
          else if (preset === 'linear') {
            k.interp = 'linear';
            k.o = 0;
            k.i = 0;
          } else {
            k.interp = 'ease';
            if (preset === 'easy') {
              k.o = 0.33;
              k.i = 0.33;
            }
            if (preset === 'smooth') {
              k.o = 0.66;
              k.i = 0.66;
            }
            if (preset === 'in') k.i = 0.66;
            if (preset === 'out') k.o = 0.66;
          }
        }
      });
    },
    deleteKeys(ids) {
      get().edit(p => {
        for (const path of Object.keys(p.anim)) {
          p.anim[path] = p.anim[path].filter(k => !ids.includes(k.id));
          if (!p.anim[path].length) delete p.anim[path];
        }
      });
      set({ selection: { kind: 'clip', id: null } });
    },
    copyKeys(ids) {
      const p = proj(),
        items = ids.map(id => findKey(p, id)).filter(found => found !== null);
      if (!items.length) return 0;
      const t0 = Math.min(...items.map(x => x.k.t));
      set({
        keyClipboard: items.map(({ path, k }) => ({ path, dt: k.t - t0, v: k.v, o: k.o, i: k.i, interp: k.interp })),
      });
      return items.length;
    },
    pasteKeys(tSec) {
      const clipboard = get().keyClipboard;
      if (!clipboard || !clipboard.length) return 0;
      const tb = snapBar(tBar(tSec), get().view.snap),
        ids: string[] = [];
      get().edit(p => {
        for (const c of clipboard) {
          const keys = p.anim[c.path] || (p.anim[c.path] = []),
            t = tb + c.dt,
            j = keys.findIndex(k => Math.abs(k.t - t) < 1e-3),
            id = uid('k');
          ids.push(id);
          const pasted: Key = { id, t, v: c.v, o: c.o, i: c.i, interp: c.interp };
          if (j >= 0) keys[j] = pasted;
          else keys.push(pasted);
          keys.sort(byT);
        }
      });
      set({ selection: { kind: 'key', ids, path: clipboard[0].path } });
      return clipboard.length;
    },
    nudgeKeys(ids, dBar) {
      const p = proj(),
        base = ids
          .map(id => findKey(p, id))
          .filter(found => found !== null)
          .map(found => ({ id: found.k.id, t: found.k.t, v: found.k.v }));
      get().dragKeys(base, dBar, 0, null, null);
    },
    /* time (s) of the previous / next key of a parameter, relative to t */
    keyNav(path, tSec, dir) {
      const keys = proj().anim[path] || [],
        tb = tBar(tSec);
      const k = dir < 0 ? [...keys].reverse().find(x => x.t < tb - 1e-3) : keys.find(x => x.t > tb + 1e-3);
      return k ? barT(k.t) : null;
    },
  };
};
