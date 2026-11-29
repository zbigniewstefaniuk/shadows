import { create } from 'zustand';
import { produce, setAutoFreeze } from 'immer';
import {
  defaultProject,
  fromV2,
  sanitize,
  paramSpec,
  EMITTER_PRESETS,
  uid,
  VARIANTS,
  TRANS_LEN,
  TRANS_LEAD,
  type EmitterPreset,
} from './model/project.ts';
import { evalKeys, type EasePreset } from './model/ease.ts';
import { tBar, barT, BAR_START, BAR_END, clamp, snapBar, DUR } from './model/song.ts';
import type {
  Clip,
  Emitter,
  Interp,
  Jobs,
  Key,
  MediaItem,
  ParamValue,
  Project,
  Selection,
  SnapMode,
  TransKind,
  Transition,
  Variant,
} from './model/types.ts';

/* ---------- editor types ---------- */
export type Quality = 1 | 2 | 4;
export type InspectorTab = 'selection' | 'physics' | 'look';
export type LibraryTab = 'media' | 'elements' | 'emitters';
export interface View {
  /** preview particle count step (renders always use the full count) */
  quality: Quality;
  inspector: InspectorTab;
  library: LibraryTab;
  /** timeline zoom; 0 = fit */
  pxPerBar: number;
  snap: SnapMode;
  showLibrary: boolean;
  showInspector: boolean;
  /** timeline height, px */
  tlh?: number;
  /** timeline cut tool: clicking a clip splits it there */
  blade?: boolean;
}
export interface FoundKey {
  path: string;
  i: number;
  k: Key;
}
/** one keyframe's value and ease, copied to paste onto others */
export interface ValueClipboard {
  v: number;
  o: number;
  i: number;
  interp: Interp;
  path: string;
}
export interface ClipboardKey {
  path: string;
  /** bars after the earliest copied key */
  dt: number;
  v: number;
  o: number;
  i: number;
  interp: Interp;
}
/** live readout while dragging something on the timeline */
export interface DragReadout {
  x: number;
  y: number;
  title: string;
  text: string;
  /** the change since the drag started, e.g. '+1.25 bars' */
  delta?: string;
}
/** a key position captured when a drag starts */
export interface KeyDragBase {
  id: string;
  t: number;
  v: number;
}
export type ClipPatch = Partial<Omit<Clip, 'id' | 'trans'>> & { trans?: Partial<Transition> };
export type MotionPreset = 'spin-left' | 'spin-right' | 'whip' | 'swing' | 'tilt' | 'push' | 'reset';
export type PasteWhat = 'value' | 'ease' | 'both';

export interface StudioState {
  /** null only until the media library and the saved project have loaded */
  project: Project | null;
  media: MediaItem[];
  jobs: Jobs;
  status: string;
  error: string;
  selection: Selection;
  /** the parameter whose curve the timeline shows */
  focusParam: string;
  view: View;
  past: Project[];
  future: Project[];
  lastTag: string | null;
  lastTagAt: number;
  keyClipboard: ClipboardKey[] | null;
  valueClipboard: ValueClipboard | null;
  drag: DragReadout | null;

  setDrag(d: DragReadout | null): void;
  copyKeyValue(id: string): ValueClipboard | null;
  pasteKeyValue(ids: string[], what?: PasteWhat): void;
  init(project: Project, media: MediaItem[]): void;
  setStatus(s: string): void;
  setError(e: string): void;
  setView(patch: Partial<View>): void;
  setMedia(media: MediaItem[]): void;
  setJobs(jobs: Jobs): void;
  edit(fn: (p: Project) => void, tag?: string | null): void;
  undo(): void;
  redo(): void;
  replace(p: Project, keepHistory?: boolean): void;
  select(kind: 'clip' | 'emitter', id: string): void;
  setFocusParam(path: string): void;

  valueAt(path: string, tSec: number): ParamValue;
  setParam(path: string, value: ParamValue, tSec: number, tag?: string | null): void;
  toggleKey(path: string, tSec: number): void;
  clearKeys(path: string, tSec: number): void;
  selectKeys(ids: string[], path?: string | null, additive?: boolean): void;
  addKeyAt(path: string, tSec: number, value?: number | null): string | null;
  dragKeys(
    base: KeyDragBase[],
    dBar: number,
    dVal: number,
    valPath: string | null,
    tag: string | null,
    snapMode?: SnapMode | null,
  ): void;
  setKeyFields(id: string, patch: Partial<Omit<Key, 'id'>>, tag?: string | null): void;
  setKeysEase(ids: string[], preset: EasePreset | 'hold'): void;
  deleteKeys(ids: string[]): void;
  copyKeys(ids: string[]): number;
  pasteKeys(tSec: number): number;
  nudgeKeys(ids: string[], dBar: number): void;
  keyNav(path: string, tSec: number, dir: number): number | null;

  setClip(id: string, patch: ClipPatch, tag?: string | null): void;
  setTransKind(id: string, kind: TransKind): void;
  moveBoundary(index: number, bar: number, tag?: string | null): void;
  splitAt(tSec: number): void;
  deleteClip(id: string): void;
  assignSubject(id: string, subject: string): void;

  addEmitter(preset: EmitterPreset, tSec: number): void;
  setEmitter(id: string, patch: Partial<Emitter>, tag?: string | null): void;
  deleteEmitter(id: string): void;
  duplicateEmitter(id: string): void;

  applyMotionPreset(clipId: string, kind: MotionPreset): void;
  setVariantProject(v: Variant, mediaIds: string[]): void;
}

const LS = (v: string) => 'wyhi-studio3-' + v;
const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o)) as T;
setAutoFreeze(false); // project objects stay plain (the engine and tests may read them freely)
const byT = (a: Key, b: Key) => a.t - b.t;
const newKey = (t: number, v: number, o = 0.33, i = 0.33): Key => ({ id: uid('k'), t, v, interp: 'ease', o, i });
/* emitter parameters are addressed by name ('em:<id>.rate') */
type Fields = Record<string, ParamValue>;
const fieldsOf = (e: Emitter) => e as unknown as Fields;
const emitterPath = (path: string) => {
  const [id = '', k = ''] = path.slice(3).split('.');
  return { id, k };
};

/* every keyframe carries a stable id so selections survive re-sorting */
export const ensureKeyIds = (p: Project): Project => {
  for (const path in p.anim) for (const k of p.anim[path]) if (!k.id) k.id = uid('k');
  return p;
};
export const findKey = (p: Project, id: string): FoundKey | null => {
  for (const path in p.anim) {
    const i = p.anim[path].findIndex(k => k.id === id);
    if (i >= 0) return { path, i, k: p.anim[path][i] };
  }
  return null;
};
export function loadProject(variant: Variant, mediaIds: string[]): { p: Project; from: 'saved' | 'v2' | 'preset' } {
  try {
    const p = sanitize(JSON.parse(localStorage.getItem(LS(variant)) || 'null'), mediaIds);
    if (p) return { p, from: 'saved' };
  } catch {
    /* fall through */
  }
  try {
    const v2: unknown = JSON.parse(localStorage.getItem('wyhi-studio2-' + variant) || 'null');
    const p = v2 ? fromV2(v2) : null;
    if (p) return { p: sanitize(p, mediaIds) || p, from: 'v2' };
  } catch {
    /* fall through */
  }
  return { p: defaultProject(variant), from: 'preset' };
}
let saveTimer = 0;
const persist = (p: Project) => {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    localStorage.setItem(LS(p.variant), JSON.stringify(p));
    localStorage.setItem('wyhi-studio3-variant', p.variant);
  }, 250);
};

export const useStudio = create<StudioState>()((set, get) => {
  /** the loaded project (actions only run once the editor is up) */
  const proj = () => {
    const p = get().project;
    if (!p) throw new Error('No project is loaded yet.');
    return p;
  };
  return {
    project: null,
    media: [],
    jobs: {},
    status: '',
    error: '',
    selection: { kind: 'clip', id: null },
    focusParam: 'motion.rotY',
    view: {
      quality: 1, // 131k particles in the preview
      inspector: 'selection',
      library: 'media',
      pxPerBar: 0,
      snap: 'beat',
      showLibrary: true,
      showInspector: true,
    },
    past: [],
    future: [],
    lastTag: null,
    lastTagAt: 0,

    keyClipboard: null,
    valueClipboard: null,
    drag: null,
    setDrag: d => set({ drag: d }),
    copyKeyValue(id) {
      const f = findKey(proj(), id);
      if (!f) return null;
      const c: ValueClipboard = { v: f.k.v, o: f.k.o, i: f.k.i, interp: f.k.interp, path: f.path };
      set({ valueClipboard: c });
      return c;
    },
    pasteKeyValue(ids, what = 'value') {
      const c = get().valueClipboard;
      if (!c || !ids.length) return;
      get().edit(p => {
        for (const id of ids) {
          const f = findKey(p, id);
          if (!f) continue;
          if (what === 'value' || what === 'both') {
            const spec = paramSpec(f.path);
            f.k.v = spec && spec.type === 'num' ? clamp(c.v, spec.min, spec.max) : c.v;
          }
          if (what === 'ease' || what === 'both') Object.assign(f.k, { o: c.o, i: c.i, interp: c.interp });
        }
      });
    },
    init(project, media) {
      set({
        project: ensureKeyIds(project),
        media,
        past: [],
        future: [],
        selection: { kind: 'clip', id: project.clips[0].id },
      });
    },
    setStatus: s => set({ status: s }),
    setError: e => set({ error: e }),
    setView: patch => set(s => ({ view: { ...s.view, ...patch } })),
    setMedia: media => set({ media }),
    setJobs: jobs => set({ jobs }),

    /* every edit goes through here: undoable, coalesced while dragging a slider (same tag within 700 ms) */
    edit(fn, tag = null) {
      /* Immer: only the branches an edit touches get new identities, so components and canvases that
         depend on untouched parts (other clips, other keyframe tracks, emitters) don't re-render */
      const s = get(),
        cur = proj(),
        now = performance.now(),
        next = produce(cur, draft => {
          fn(draft);
          ensureKeyIds(draft);
        });
      if (next === cur) return;
      const coalesce = tag && tag === s.lastTag && now - s.lastTagAt < 700;
      set({
        project: next,
        past: coalesce ? s.past : [...s.past.slice(-120), cur],
        future: [],
        lastTag: tag,
        lastTagAt: now,
      });
      persist(next);
    },
    undo() {
      const s = get();
      if (!s.past.length) return;
      const p = s.past[s.past.length - 1];
      set({ project: p, past: s.past.slice(0, -1), future: [proj(), ...s.future], lastTag: null });
      persist(p);
    },
    redo() {
      const s = get();
      if (!s.future.length) return;
      const p = s.future[0];
      set({ project: p, future: s.future.slice(1), past: [...s.past, proj()], lastTag: null });
      persist(p);
    },
    replace(p, keepHistory = true) {
      const s = get();
      ensureKeyIds(p);
      set({
        project: p,
        past: keepHistory && s.project ? [...s.past, s.project] : [],
        future: [],
        selection: { kind: 'clip', id: p.clips[0].id },
      });
      persist(p);
    },

    select: (kind, id) => set({ selection: { kind, id } }),
    setFocusParam: path => set({ focusParam: path }),

    /* ---------- parameters (scene, emitter, clip) with keyframes ---------- */
    valueAt(path, tSec) {
      const p = proj(),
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
    /* ---------- keyframes by id: selection, drag, ease, copy/paste ---------- */
    selectKeys(ids, path = null, additive = false) {
      const cur = get().selection;
      let list = ids;
      if (additive && cur.kind === 'key') {
        const s = new Set(cur.ids);
        for (const id of ids) {
          if (s.has(id)) s.delete(id);
          else s.add(id);
        }
        list = [...s];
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
          const f = findKey(p, b.id);
          if (!f) continue;
          f.k.t = snapBar(b.t + dBar, snap);
          if (dVal && f.path === valPath) {
            const spec = paramSpec(f.path);
            f.k.v = spec && spec.type === 'num' ? clamp(b.v + dVal, spec.min, spec.max) : b.v + dVal;
          }
        }
        for (const path in p.anim) p.anim[path].sort(byT);
      }, tag);
    },
    setKeyFields(id, patch, tag) {
      get().edit(p => {
        const f = findKey(p, id);
        if (!f) return;
        Object.assign(f.k, patch);
        p.anim[f.path].sort(byT);
      }, tag);
    },
    setKeysEase(ids, preset) {
      get().edit(p => {
        for (const id of ids) {
          const f = findKey(p, id);
          if (!f) continue;
          const k = f.k;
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
        items = ids.map(id => findKey(p, id)).filter(f => f !== null);
      if (!items.length) return 0;
      const t0 = Math.min(...items.map(x => x.k.t));
      set({
        keyClipboard: items.map(({ path, k }) => ({ path, dt: k.t - t0, v: k.v, o: k.o, i: k.i, interp: k.interp })),
      });
      return items.length;
    },
    pasteKeys(tSec) {
      const clip = get().keyClipboard;
      if (!clip || !clip.length) return 0;
      const tb = snapBar(tBar(tSec), get().view.snap),
        ids: string[] = [];
      get().edit(p => {
        for (const c of clip) {
          const keys = p.anim[c.path] || (p.anim[c.path] = []),
            t = tb + c.dt,
            j = keys.findIndex(k => Math.abs(k.t - t) < 1e-3),
            id = uid('k');
          ids.push(id);
          const nk: Key = { id, t, v: c.v, o: c.o, i: c.i, interp: c.interp };
          if (j >= 0) keys[j] = nk;
          else keys.push(nk);
          keys.sort(byT);
        }
      });
      set({ selection: { kind: 'key', ids, path: clip[0].path } });
      return clip.length;
    },
    nudgeKeys(ids, dBar) {
      const p = proj(),
        base = ids
          .map(id => findKey(p, id))
          .filter(f => f !== null)
          .map(f => ({ id: f.k.id, t: f.k.t, v: f.k.v }));
      get().dragKeys(base, dBar, 0, null, null);
    },
    /* time (s) of the previous / next key of a parameter, relative to t */
    keyNav(path, tSec, dir) {
      const keys = proj().anim[path] || [],
        tb = tBar(tSec);
      const k = dir < 0 ? [...keys].reverse().find(x => x.t < tb - 1e-3) : keys.find(x => x.t > tb + 1e-3);
      return k ? barT(k.t) : null;
    },

    /* ---------- clips ---------- */
    setClip(id, patch, tag) {
      get().edit(p => {
        const c = p.clips.find(x => x.id === id);
        if (!c) return;
        const { trans, ...rest } = patch;
        if (trans) c.trans = { ...c.trans, ...trans };
        Object.assign(c, rest);
      }, tag);
    },
    setTransKind(id, kind) {
      get().edit(p => {
        const c = p.clips.find(x => x.id === id);
        if (c) c.trans = { ...c.trans, kind, beats: TRANS_LEN[kind], lead: TRANS_LEAD[kind] };
      });
    },
    moveBoundary(index, bar, tag) {
      // the cut between clip index-1 and clip index
      get().edit(p => {
        const a = p.clips[index - 1],
          b = p.clips[index];
        if (!a || !b) return;
        const nb = clamp(bar, a.start + 0.25, b.end - 0.25);
        a.end = nb;
        b.start = nb;
      }, tag);
    },
    splitAt(tSec) {
      const p = proj(),
        bar = snapBar(tBar(tSec), get().view.snap),
        c = p.clips.find(x => bar > x.start + 0.2 && bar < x.end - 0.2);
      if (!c) return;
      const nid = uid('c');
      get().edit(q => {
        const k = q.clips.findIndex(x => x.id === c.id),
          cc = q.clips[k];
        const n: Clip = {
          ...clone(cc),
          id: nid,
          start: bar,
          trans: { kind: 'none', beats: TRANS_LEN.none, lead: 0, debris: null },
        };
        cc.end = bar;
        q.clips.splice(k + 1, 0, n);
      });
      set({ selection: { kind: 'clip', id: nid } });
    },
    deleteClip(id) {
      if (proj().clips.length < 2) return;
      get().edit(q => {
        const k = q.clips.findIndex(x => x.id === id);
        if (k < 0) return;
        if (k > 0) q.clips[k - 1].end = q.clips[k].end;
        else q.clips[1].start = q.clips[0].start;
        q.clips.splice(k, 1);
      });
      set({ selection: { kind: 'clip', id: null } });
    },
    assignSubject(id, subject) {
      get().edit(p => {
        const c = p.clips.find(x => x.id === id);
        if (c) c.subject = subject;
      });
    },

    /* ---------- emitters ---------- */
    addEmitter(preset, tSec) {
      const p = proj(),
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
      const src = proj().emitters.find(x => x.id === id);
      if (!src) return;
      const n: Emitter = { ...clone(src), id: uid('e'), name: src.name + ' copy' };
      get().edit(p => {
        p.emitters.push(n);
      });
      set({ selection: { kind: 'emitter', id: n.id } });
    },

    /* ---------- motion presets for a clip (writes eased keys across the clip) ---------- */
    applyMotionPreset(clipId, kind) {
      const c = proj().clips.find(x => x.id === clipId);
      if (!c) return;
      const a = c.start,
        b = c.end,
        mid = (a + b) / 2;
      get().edit(q => {
        const put = (path: string, keys: [t: number, v: number, o?: number, i?: number][]) => {
          const old = (q.anim[path] || []).filter(k => k.t < a - 1e-3 || k.t > b + 1e-3);
          q.anim[path] = [...old, ...keys.map(([t, v, o = 0.5, i = 0.5]) => newKey(t, v, o, i))].sort(byT);
        };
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
          for (const k of [
            'motion.rotY',
            'motion.rotX',
            'motion.rotZ',
            'motion.posX',
            'motion.posY',
            'motion.posZ',
            'motion.scale',
          ]) {
            const keys = q.anim[k];
            if (keys) {
              q.anim[k] = keys.filter(x => x.t < a - 1e-3 || x.t > b + 1e-3);
              if (!q.anim[k].length) delete q.anim[k];
            }
          }
      }, null);
      set({ focusParam: kind === 'tilt' ? 'motion.rotX' : kind === 'push' ? 'motion.posZ' : 'motion.rotY' });
    },

    setVariantProject(v, mediaIds) {
      const { p } = loadProject(v, mediaIds);
      ensureKeyIds(p);
      set({ project: p, past: [], future: [], selection: { kind: 'clip', id: p.clips[0].id } });
      localStorage.setItem('wyhi-studio3-variant', v);
    },
  };
});

export interface PlayState {
  t: number;
  playing: boolean;
  setT(t: number): void;
  setPlaying(on: boolean): void;
}
/* playback lives in a tiny separate store so 60 fps time updates don't re-render the editor */
export const usePlay = create<PlayState>()(set => ({
  t: 30,
  playing: false,
  setT: t => set({ t: clamp(t, 0, DUR - 0.01) }),
  setPlaying: playing => set({ playing }),
}));

/* plain (non-hook) accessors for event handlers — React Compiler treats anything named use* as a hook */
export const studio = () => useStudio.getState();
export const playState = () => usePlay.getState();
const loaded = (p: Project | null): Project => {
  if (!p) throw new Error('No project is loaded yet.');
  return p;
};
/** the loaded project, for event handlers (the editor only renders once one is loaded) */
export const currentProject = (): Project => loaded(useStudio.getState().project);
/** subscribe to part of the loaded project; for components that render only once a project is loaded */
export function useProject<T>(selector: (p: Project) => T): T {
  return useStudio(s => selector(loaded(s.project)));
}
export { VARIANTS, barT, tBar, BAR_START, BAR_END };
