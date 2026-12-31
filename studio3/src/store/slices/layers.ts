import { CLIP_MIN_BARS } from '../../constants.ts';
import { lengthOf, pictureContent } from '../../model/arrange.ts';
import { findClip, layerOf, liftOffMain, mergeIntoMain, putOnLayer, takeOffLayer } from '../../model/layers.ts';
import { forgetOwnKeys, shiftOwnKeys } from '../../model/own-settings.ts';
import { uid } from '../../model/project.ts';
import { BAR_END, BAR_START, clamp, tBar } from '../../model/song.ts';
import type { Clip, Project } from '../../model/types.ts';
import { trimmedScene } from '../../model/ray-scene.ts';
import { startingAt, startSeconds } from '../../model/video-sync.ts';
import { loaded } from '../helpers.ts';
import type { LayersSlice, StudioSlice } from '../types.ts';

function movedTo(p: Project, clip: Clip, wanted: number): Clip {
  const start = clamp(wanted, BAR_START, BAR_END - lengthOf(clip));
  shiftOwnKeys(p, clip.id, start - clip.start);
  return { ...clip, start, end: start + lengthOf(clip) };
}

export const layersSlice: StudioSlice<LayersSlice> = (set, get) => {
  const editClip = (id: string, change: (p: Project) => void) => {
    get().edit(change);
    set({ selection: { kind: 'clip', id } });
  };
  return {
    addOnLayer(subject, layerId, span) {
      const id = uid('c');
      editClip(id, p => putOnLayer(p, layerId, { ...pictureContent(subject), ...span, id, videoLead: 0 }));
    },
    moveLayerClip(id, start, layerId) {
      editClip(id, p => {
        const clip = takeOffLayer(p, id);
        if (clip) putOnLayer(p, layerId, movedTo(p, clip, start));
      });
    },
    trimLayerClip(id, edge, bar, tag) {
      get().edit(p => {
        const lane = layerOf(p, id)?.clips ?? [];
        const index = lane.findIndex(clip => clip.id === id);
        if (index < 0) return;
        const { start, end } = lane[index];
        const earliest = lane[index - 1]?.end ?? BAR_START;
        const latest = lane[index + 1]?.start ?? BAR_END;
        if (edge === 'end') lane[index].end = clamp(bar, start + CLIP_MIN_BARS, latest);
        else {
          const from = clamp(bar, earliest, end - CLIP_MIN_BARS);
          Object.assign(lane[index], startingAt(lane, index, from), trimmedScene(lane[index], from));
        }
      }, tag);
    },
    liftClip(id, start, layerId) {
      if (loaded(get().project).clips.length < 2) {
        get().setStatus('The last clip has to stay on the main lane. Drop another photo or video there first.');
        return;
      }
      editClip(id, p => {
        const clip = liftOffMain(p, id);
        if (clip) putOnLayer(p, layerId, movedTo(p, clip, start));
      });
    },
    lowerClip(id, start) {
      editClip(id, p => {
        const clip = takeOffLayer(p, id);
        if (clip) mergeIntoMain(p, movedTo(p, clip, start));
      });
    },
    playInSong(id, soundAt) {
      const lane = layerOf(loaded(get().project), id)?.id ?? null;
      editClip(id, p => {
        const clip = lane ? takeOffLayer(p, id) : liftOffMain(p, id);
        if (!clip) return;
        const moved = movedTo(p, clip, tBar(Math.max(0, soundAt)));
        putOnLayer(p, lane, { ...moved, videoLead: startSeconds(moved.start) - soundAt });
      });
    },
    renameLayer(id, name) {
      get().edit(p => {
        const layer = p.layers.find(each => each.id === id);
        if (layer && name.trim()) layer.name = name.trim();
      });
    },
    showLayer(id, visibility) {
      get().edit(p => {
        const layer = p.layers.find(each => each.id === id);
        if (layer) layer.visibility = visibility;
      });
    },
    reorderLayer(id, steps) {
      get().edit(p => {
        const from = p.layers.findIndex(each => each.id === id);
        const to = from + steps;
        if (from < 0 || to < 0 || to >= p.layers.length) return;
        [p.layers[from], p.layers[to]] = [p.layers[to], p.layers[from]];
      });
    },
    deleteLayer(id) {
      const layer = loaded(get().project).layers.find(each => each.id === id);
      if (!layer) return;
      get().edit(p => {
        p.layers = p.layers.filter(each => each.id !== id);
        for (const clip of layer.clips) forgetOwnKeys(p, clip.id);
      });
      const { selection, project } = get();
      if (selection.kind === 'clip' && project && !findClip(project, selection.id))
        set({ selection: { kind: 'clip', id: null } });
    },
  };
};
