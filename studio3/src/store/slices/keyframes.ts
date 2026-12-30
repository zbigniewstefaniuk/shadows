import { original } from 'immer';
import { paramSpec, uid } from '../../model/project.ts';
import { BAR_END, BAR_START, barT, clamp, snapBar, tBar } from '../../model/song.ts';
import type { Anim, Key, KeyShape, Project } from '../../model/types.ts';
import { DUPLICATE_GAP_BARS, SAME_BAR } from '../../constants.ts';
import { byT, findKey, loaded, newKey } from '../helpers.ts';
import type { ClipboardKey, FoundKey, KeyDragBase, KeyframesSlice, StudioSlice, ValueClipboard } from '../types.ts';

const SMOOTH_INFLUENCE = 1 / 3;
const inSong = (bar: number) => clamp(bar, BAR_START, BAR_END);

const shapeOf = (key: Key): KeyShape => ({
  v: key.v,
  interp: key.interp,
  o: key.o,
  i: key.i,
  speedIn: key.speedIn,
  speedOut: key.speedOut,
  broken: key.broken,
});

function smoothSpeeds(previous: Key | undefined, key: Key, next: Key | undefined) {
  if (!previous || !next) return { speedIn: 0, speedOut: 0 };
  const slopeBefore = (key.v - previous.v) / Math.max(SAME_BAR, key.t - previous.t);
  const slopeAfter = (next.v - key.v) / Math.max(SAME_BAR, next.t - key.t);
  if (slopeBefore * slopeAfter <= 0) return { speedIn: 0, speedOut: 0 };
  const through = (next.v - previous.v) / Math.max(SAME_BAR, next.t - previous.t);
  const limit = 3 * Math.min(Math.abs(slopeBefore), Math.abs(slopeAfter));
  const speed = Math.sign(through) * Math.min(Math.abs(through), limit);
  return { speedIn: speed, speedOut: speed };
}

function settleTracks(anim: Anim, winners: ReadonlySet<string>) {
  for (const path of Object.keys(anim)) {
    const keys = anim[path];
    const taken = keys.filter(key => winners.has(key.id)).map(key => key.t);
    if (!taken.length) continue;
    keys.sort(byT);
    const kept = keys.filter(key => winners.has(key.id) || !taken.some(bar => Math.abs(bar - key.t) < SAME_BAR));
    if (kept.length !== keys.length) anim[path] = kept;
  }
}

function forKeys(project: Project, ids: readonly string[], change: (found: FoundKey) => void) {
  const wanted = new Set(ids);
  for (const [path, keys] of Object.entries(project.anim))
    keys.forEach((k, i) => {
      if (wanted.has(k.id)) change({ path, i, k });
    });
}

type KeySpot = Pick<Key, 't' | 'v'>;

function moveKeys(anim: Anim, base: readonly KeyDragBase[], spotOf: (from: KeyDragBase, path: string) => KeySpot) {
  const grabbed = new Map(base.map(from => [from.id, from]));
  for (const [path, keys] of Object.entries(original(anim) ?? anim)) {
    const moved = keys.map(key => {
      const from = grabbed.get(key.id);
      if (!from) return key;
      const { t, v } = spotOf(from, path);
      return t === key.t && v === key.v ? key : { ...key, t, v };
    });
    if (moved.some((key, index) => key !== keys[index])) anim[path] = moved.sort(byT);
  }
}

export const keyframesSlice: StudioSlice<KeyframesSlice> = (set, get) => {
  const proj = () => loaded(get().project);
  const pasteAt = (entries: ClipboardKey[], startBar: number, ontoPath: string | null) => {
    const span = Math.max(...entries.map(entry => entry.dt));
    const start = clamp(startBar, BAR_START, Math.max(BAR_START, BAR_END - span));
    const single = new Set(entries.map(entry => entry.path)).size === 1;
    const target = (entry: ClipboardKey) => (ontoPath && single ? ontoPath : entry.path);
    const ids: string[] = [];
    get().edit(p => {
      for (const entry of entries) {
        const path = target(entry);
        const spec = paramSpec(path);
        const keys = p.anim[path] || (p.anim[path] = []);
        const key: Key = {
          ...entry.shape,
          id: uid('k'),
          t: inSong(start + entry.dt),
          v: spec && spec.type === 'num' ? clamp(entry.shape.v, spec.min, spec.max) : entry.shape.v,
        };
        ids.push(key.id);
        keys.push(key);
      }
      settleTracks(p.anim, new Set(ids));
    });
    set({ selection: { kind: 'key', ids, path: target(entries[0]) }, focusParam: target(entries[0]) });
    return ids.length;
  };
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
        speedIn: found.k.speedIn,
        speedOut: found.k.speedOut,
        broken: found.k.broken,
        path: found.path,
      };
      set({ valueClipboard: copied });
      return copied;
    },
    pasteKeyValue(ids, what = 'value') {
      const copied = get().valueClipboard;
      if (!copied || !ids.length) return;
      get().edit(p => {
        forKeys(p, ids, ({ path, k }) => {
          if (what === 'value' || what === 'both') {
            const spec = paramSpec(path);
            k.v = spec && spec.type === 'num' ? clamp(copied.v, spec.min, spec.max) : copied.v;
          }
          if (what === 'ease' || what === 'both')
            Object.assign(k, {
              o: copied.o,
              i: copied.i,
              interp: copied.interp,
              speedIn: copied.speedIn,
              speedOut: copied.speedOut,
              broken: copied.broken,
            });
        });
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
      const tb = snapBar(tBar(tSec), get().view.snap);
      const v = clamp(value ?? Number(get().valueAt(path, barT(tb))), spec.min, spec.max);
      let id = uid('k');
      get().edit(p => {
        const keys = p.anim[path] || (p.anim[path] = []);
        const j = keys.findIndex(k => Math.abs(k.t - tb) < 1e-3);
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
    dragKeys(base, dBar, dVal, valPath, tag) {
      get().edit(p => {
        moveKeys(p.anim, base, (from, path) => {
          const t = inSong(from.t + dBar);
          if (!dVal || path !== valPath) return { t, v: from.v };
          const spec = paramSpec(path);
          const v = from.v + dVal;
          return { t, v: spec && spec.type === 'num' ? clamp(v, spec.min, spec.max) : v };
        });
      }, tag);
    },
    stretchKeys(base, anchor, factor, tag) {
      const f = Math.max(0.02, factor);
      get().edit(p => {
        moveKeys(p.anim, base, from => ({ t: inSong(anchor + (from.t - anchor) * f), v: from.v }));
      }, tag);
    },
    settleKeys(ids, tag) {
      const winners = new Set(ids);
      get().edit(p => settleTracks(p.anim, winners), tag);
    },
    setKeyFields(id, patch, tag) {
      get().edit(p => {
        const found = findKey(p, id);
        if (!found) return;
        Object.assign(found.k, patch);
        p.anim[found.path].sort(byT);
      }, tag);
    },
    setKeysFields(ids, patch, tag) {
      get().edit(p => {
        forKeys(p, ids, ({ k }) => Object.assign(k, patch));
      }, tag);
    },
    setKeysEase(ids, preset) {
      get().edit(p => {
        forKeys(p, ids, ({ k }) => {
          if (preset === 'hold') k.interp = 'hold';
          else if (preset === 'linear') {
            k.interp = 'linear';
            k.o = 0;
            k.i = 0;
            delete k.speedIn;
            delete k.speedOut;
          } else {
            k.interp = 'ease';
            if (preset === 'easy') Object.assign(k, { o: 0.33, i: 0.33, speedIn: 0, speedOut: 0 });
            if (preset === 'smooth') Object.assign(k, { o: 0.66, i: 0.66, speedIn: 0, speedOut: 0 });
            if (preset === 'in') Object.assign(k, { i: 0.66, speedIn: 0 });
            if (preset === 'out') Object.assign(k, { o: 0.66, speedOut: 0 });
          }
        });
      });
    },
    smoothKeys(ids) {
      get().edit(p => {
        forKeys(p, ids, ({ path, i, k }) => {
          const keys = p.anim[path];
          Object.assign(k, {
            interp: 'ease',
            o: SMOOTH_INFLUENCE,
            i: SMOOTH_INFLUENCE,
            broken: false,
            ...smoothSpeeds(keys[i - 1], k, keys[i + 1]),
          });
        });
      });
    },
    deleteKeys(ids) {
      const doomed = new Set(ids);
      get().edit(p => {
        for (const path of Object.keys(p.anim)) {
          p.anim[path] = p.anim[path].filter(k => !doomed.has(k.id));
          if (!p.anim[path].length) delete p.anim[path];
        }
      });
      set({ selection: { kind: 'clip', id: null } });
    },
    copyKeys(ids) {
      const p = proj();
      const items = ids.map(id => findKey(p, id)).filter(found => found !== null);
      if (!items.length) return 0;
      const t0 = Math.min(...items.map(x => x.k.t));
      set({
        keyClipboard: items.map(({ path, k }) => ({ path, dt: k.t - t0, shape: shapeOf(k) })),
        clipClipboard: null,
      });
      return items.length;
    },
    cutKeys(ids) {
      const count = get().copyKeys(ids);
      if (count) get().deleteKeys(ids);
      return count;
    },
    pasteKeys(tSec, ontoPath = null) {
      const clipboard = get().keyClipboard;
      if (!clipboard || !clipboard.length) return 0;
      return pasteAt(clipboard, snapBar(tBar(tSec), get().view.snap), ontoPath);
    },
    duplicateKeys(ids) {
      const p = proj();
      const items = ids.map(id => findKey(p, id)).filter(found => found !== null);
      if (!items.length) return 0;
      const t0 = Math.min(...items.map(x => x.k.t));
      const t1 = Math.max(...items.map(x => x.k.t));
      const copies = items.map(({ path, k }) => ({ path, dt: k.t - t0, shape: shapeOf(k) }));
      return pasteAt(copies, t1 + DUPLICATE_GAP_BARS, null);
    },
    selectAllKeys(path = null) {
      const anim = proj().anim;
      const paths = path ? [path] : Object.keys(anim);
      const ids = paths.flatMap(name => (anim[name] ?? []).map(k => k.id));
      set({
        selection: ids.length ? { kind: 'key', ids, path: path ?? get().focusParam } : { kind: 'clip', id: null },
      });
      return ids.length;
    },
    nudgeKeys(ids, dBar) {
      const p = proj();
      const base = ids
        .map(id => findKey(p, id))
        .filter(found => found !== null)
        .map(found => ({ id: found.k.id, t: found.k.t, v: found.k.v }));
      get().dragKeys(base, dBar, 0, null, null);
    },
    keyNav(path, tSec, dir) {
      const keys = proj().anim[path] || [];
      const tb = tBar(tSec);
      const k = dir < 0 ? [...keys].reverse().find(x => x.t < tb - 1e-3) : keys.find(x => x.t > tb + 1e-3);
      return k ? barT(k.t) : null;
    },
  };
};
