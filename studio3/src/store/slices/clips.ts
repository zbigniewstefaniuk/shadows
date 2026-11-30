import { TRANS_LEN, TRANS_LEAD, uid } from '../../model/project.ts';
import { clamp, snapBar, tBar } from '../../model/song.ts';
import type { Clip } from '../../model/types.ts';
import { clone, loaded } from '../helpers.ts';
import type { ClipsSlice, StudioSlice } from '../types.ts';

export const clipsSlice: StudioSlice<ClipsSlice> = (set, get) => ({
  setClip(id, patch, tag) {
    get().edit(p => {
      const c = p.clips.find(x => x.id === id);
      if (!c) return;
      const { trans, ...rest } = patch;
      if (trans) c.trans = { ...c.trans, ...trans };
      if (rest.subject !== undefined && rest.subject !== c.subject) delete c.videoTrim;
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
    get().edit(p => {
      const a = p.clips[index - 1];
      const b = p.clips[index];
      if (!a || !b) return;
      const cut = clamp(bar, a.start + 0.25, b.end - 0.25);
      a.end = cut;
      b.start = cut;
    }, tag);
  },
  splitAt(tSec) {
    const p = loaded(get().project);
    const bar = snapBar(tBar(tSec), get().view.snap);
    const c = p.clips.find(x => bar > x.start + 0.2 && bar < x.end - 0.2);
    if (!c) return;
    const newId = uid('c');
    get().edit(q => {
      const index = q.clips.findIndex(x => x.id === c.id);
      const head = q.clips[index];
      const tail: Clip = {
        ...clone(head),
        id: newId,
        start: bar,
        trans: { kind: 'none', beats: TRANS_LEN.none, lead: 0, debris: null, accent: false },
      };
      head.end = bar;
      q.clips.splice(index + 1, 0, tail);
    });
    set({ selection: { kind: 'clip', id: newId } });
  },
  deleteClip(id) {
    if (loaded(get().project).clips.length < 2) return;
    get().edit(q => {
      const index = q.clips.findIndex(x => x.id === id);
      if (index < 0) return;
      if (index > 0) q.clips[index - 1].end = q.clips[index].end;
      else q.clips[1].start = q.clips[0].start;
      q.clips.splice(index, 1);
    });
    set({ selection: { kind: 'clip', id: null } });
  },
  assignSubject(id, subject) {
    get().edit(p => {
      const c = p.clips.find(x => x.id === id);
      if (!c || c.subject === subject) return;
      c.subject = subject;
      delete c.videoTrim;
    });
  },
});
