import {
  contentOf,
  copyClip,
  insertClip,
  layOwnTracks,
  lengthOf,
  moveClip,
  pictureContent,
  removeClip,
  roomFor,
  softCut,
  spotAt,
  spotBeside,
  swapClips,
  withFreshIds,
  ownTracksOf,
  type ClipContent,
  type ClipMotion,
  type ClipSpot,
  type CopiedClip,
} from '../../model/arrange.ts';
import { clipShownAt, findClip, laneOf, layerOf, putOnLayer, takeOffLayer } from '../../model/layers.ts';
import { copyOwnKeys, forgetOwnKeys } from '../../model/own-settings.ts';
import { TRANS_LEN, TRANS_LEAD, uid } from '../../model/project.ts';
import { rayScenePart, trimmedScene } from '../../model/ray-scene.ts';
import { BAR_END, clamp, snapBar, tBar } from '../../model/song.ts';
import type { Clip, Project } from '../../model/types.ts';
import { pinContinuing, pinned, startingAt } from '../../model/video-sync.ts';
import { CLIP_MIN_BARS } from '../../constants.ts';
import { byT, clone, loaded } from '../helpers.ts';
import type { ClipsSlice, StudioSlice } from '../types.ts';

function showOther(p: Project, clip: Clip, subject: string) {
  if (clip.subject === subject) return;
  pinContinuing(laneOf(p, clip.id));
  clip.subject = subject;
  delete clip.videoTrim;
  delete clip.videoLead;
}

function copyLayerClip(p: Project, id: string): CopiedClip | null {
  const layer = layerOf(p, id);
  if (!layer) return null;
  const clip = pinned(
    layer.clips,
    layer.clips.findIndex(each => each.id === id),
  );
  const { start, end } = clip;
  const motion: ClipMotion = { span: { start, end }, tracks: {}, ownTracks: ownTracksOf(p.anim, id) };
  return { content: contentOf(clip), motion, layerId: layer.id };
}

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
  const addLayerClip = ({ content, motion, layerId }: CopiedClip, from: number) => {
    const id = uid('c');
    const bars = lengthOf(motion.span);
    const start = Math.min(from, BAR_END - bars);
    const span = { start, end: start + bars };
    get().edit(p => {
      putOnLayer(p, layerId, { ...clone(content), ...span, id });
      layOwnTracks(p.anim, id, withFreshIds(motion), span);
    });
    set({ selection: { kind: 'clip', id } });
  };
  return {
    clipClipboard: null,

    setClip(id, patch, tag) {
      get().edit(p => {
        const c = findClip(p, id);
        if (!c) return;
        const { trans, ...rest } = patch;
        if (trans) c.trans = { ...c.trans, ...trans };
        if (rest.subject !== undefined) showOther(p, c, rest.subject);
        Object.assign(c, rest);
      }, tag);
    },
    setTransKind(id, kind) {
      get().edit(p => {
        const c = findClip(p, id);
        if (c) c.trans = { ...c.trans, kind, beats: TRANS_LEN[kind], lead: TRANS_LEAD[kind] };
      });
    },
    moveBoundary(index, bar, keyIds, tag) {
      get().edit(p => {
        const a = p.clips[index - 1];
        const b = p.clips[index];
        if (!a || !b) return;
        const cut = clamp(bar, a.start + CLIP_MIN_BARS, b.end - CLIP_MIN_BARS);
        Object.assign(b, startingAt(p.clips, index, cut), trimmedScene(b, cut));
        a.end = cut;
        for (const keys of Object.values(p.anim)) {
          const onCut = keys.filter(key => keyIds.includes(key.id));
          for (const key of onCut) key.t = cut;
          if (onCut.length) keys.sort(byT);
        }
      }, tag);
    },
    splitAt(bar, clipId) {
      const p = loaded(get().project);
      const c = clipId ? findClip(p, clipId) : clipShownAt(p, bar);
      if (!c || !roomFor(c, bar)) return;
      const newId = uid('c');
      get().edit(q => {
        const lane = laneOf(q, c.id);
        const index = lane.findIndex(x => x.id === c.id);
        const tail: Clip = { ...clone(startingAt(lane, index, bar)), id: newId, trans: softCut() };
        lane[index] = rayScenePart({ ...lane[index], end: bar }, c);
        lane.splice(index + 1, 0, rayScenePart(tail, c));
        copyOwnKeys(q, c.id, newId);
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
      const project = loaded(get().project);
      const layered = layerOf(project, id) !== undefined;
      if (!layered && project.clips.length < 2) return;
      get().edit(p => {
        if (layered) {
          takeOffLayer(p, id);
          forgetOwnKeys(p, id);
        } else removeClip(p, id);
      });
      set({ selection: { kind: 'clip', id: null } });
    },
    copyClip(id) {
      const p = loaded(get().project);
      set({ clipClipboard: copyLayerClip(p, id) ?? copyClip(p, id), keyClipboard: null });
    },
    cutClip(id) {
      get().copyClip(id);
      get().deleteClip(id);
    },
    pasteClip(tSec) {
      const copied = get().clipClipboard;
      if (!copied) return;
      if (copied.layerId) {
        addLayerClip(copied, snapBar(tBar(tSec), get().view.snap));
        return;
      }
      const spot = spotAt(loaded(get().project).clips, tBar(tSec), get().view.snap);
      addClip(spot, copied.content, copied.motion);
    },
    duplicateClip(id) {
      const p = loaded(get().project);
      const layered = copyLayerClip(p, id);
      if (layered) {
        addLayerClip(layered, layered.motion.span.end);
        return;
      }
      const copied = copyClip(p, id);
      if (copied) addClip(spotBeside(p.clips, id, 'after', get().view.snap), copied.content, copied.motion);
    },
    insertPicture(subject, spot) {
      addClip(spot, pictureContent(subject));
    },
    assignSubject(id, subject) {
      get().edit(p => {
        const c = findClip(p, id);
        if (c) showOther(p, c, subject);
      });
    },
  };
};
