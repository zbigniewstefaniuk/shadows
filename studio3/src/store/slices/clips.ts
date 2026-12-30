import {
  copyClip,
  insertClip,
  moveClip,
  pictureContent,
  removeClip,
  roomFor,
  softCut,
  spotAt,
  spotBeside,
  swapClips,
  type ClipContent,
  type ClipMotion,
  type ClipSpot,
} from '../../model/arrange.ts';
import { TRANS_LEN, TRANS_LEAD, uid } from '../../model/project.ts';
import { clamp, tBar } from '../../model/song.ts';
import type { Clip } from '../../model/types.ts';
import { CLIP_MIN_BARS } from '../../constants.ts';
import { byT, clone, loaded } from '../helpers.ts';
import type { ClipsSlice, StudioSlice } from '../types.ts';

export const clipsSlice: StudioSlice<ClipsSlice> = (set, get) => {
  const addClip = (spot: ClipSpot | null, content: ClipContent, motion?: ClipMotion) => {
    if (!spot) {
      get().setStatus('This clip is too short to share its time with another one. Make it longer first.');
      return;
    }
    let id: string | null = null;
    get().edit(p => {
      id = insertClip(p, spot, content, motion);
    });
    set({ selection: { kind: 'clip', id } });
  };
  return {
    clipClipboard: null,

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
    moveBoundary(index, bar, keyIds, tag) {
      get().edit(p => {
        const a = p.clips[index - 1];
        const b = p.clips[index];
        if (!a || !b) return;
        const cut = clamp(bar, a.start + CLIP_MIN_BARS, b.end - CLIP_MIN_BARS);
        a.end = cut;
        b.start = cut;
        for (const keys of Object.values(p.anim)) {
          const onCut = keys.filter(key => keyIds.includes(key.id));
          for (const key of onCut) key.t = cut;
          if (onCut.length) keys.sort(byT);
        }
      }, tag);
    },
    splitAt(bar) {
      const c = loaded(get().project).clips.find(x => roomFor(x, bar));
      if (!c) return;
      const newId = uid('c');
      get().edit(q => {
        const index = q.clips.findIndex(x => x.id === c.id);
        const head = q.clips[index];
        const tail: Clip = { ...clone(head), id: newId, start: bar, trans: softCut() };
        head.end = bar;
        q.clips.splice(index + 1, 0, tail);
      });
      set({ selection: { kind: 'clip', id: newId } });
    },
    moveClip(id, gap) {
      get().edit(p => moveClip(p, id, gap));
      set({ selection: { kind: 'clip', id } });
    },
    swapClips(firstId, secondId) {
      get().edit(p => swapClips(p, firstId, secondId));
      set({ selection: { kind: 'clip', id: firstId } });
    },
    deleteClip(id) {
      if (loaded(get().project).clips.length < 2) return;
      get().edit(p => removeClip(p, id));
      set({ selection: { kind: 'clip', id: null } });
    },
    copyClip(id) {
      set({ clipClipboard: copyClip(loaded(get().project), id), keyClipboard: null });
    },
    cutClip(id) {
      get().copyClip(id);
      get().deleteClip(id);
    },
    pasteClip(tSec) {
      const copied = get().clipClipboard;
      if (!copied) return;
      const spot = spotAt(loaded(get().project).clips, tBar(tSec), get().view.snap);
      addClip(spot, copied.content, copied.motion);
    },
    duplicateClip(id) {
      const p = loaded(get().project);
      const copied = copyClip(p, id);
      if (copied) addClip(spotBeside(p.clips, id, 'after', get().view.snap), copied.content, copied.motion);
    },
    insertPicture(subject, spot) {
      addClip(spot, pictureContent(subject));
    },
    assignSubject(id, subject) {
      get().edit(p => {
        const c = p.clips.find(x => x.id === id);
        if (!c || c.subject === subject) return;
        c.subject = subject;
        delete c.videoTrim;
      });
    },
  };
};
