import { CLIP_MIN_BARS, SAME_BAR } from '../constants.ts';
import { extendBack, type Span } from './arrange.ts';
import { copyOwnKeys, forgetOwnKeys } from './own-settings.ts';
import { uid } from './project.ts';
import { rayScenePart } from './ray-scene.ts';
import { BAR_END, BAR_START, clamp } from './song.ts';
import type { Clip, Layer, Project } from './types.ts';
import { pinContinuing, pinned, startSeconds } from './video-sync.ts';

type Lanes = Pick<Project, 'clips' | 'layers'>;
export interface ShownClip extends Clip {
  sourceId: string;
  videoLead: number;
}

const byStart = (a: Clip, b: Clip) => a.start - b.start;
const covers = ({ start, end }: Span, bar: number) => bar >= start && bar < end;
const overlap = (a: Span, b: Span) => a.start < b.end - SAME_BAR && b.start < a.end - SAME_BAR;

export const allClips = ({ clips, layers }: Lanes): Clip[] => [...clips, ...layers.flatMap(layer => layer.clips)];
export const findClip = (lanes: Lanes, id: string | null) => allClips(lanes).find(clip => clip.id === id);
export const layerOf = ({ layers }: Lanes, clipId: string | null) =>
  layers.find(layer => layer.clips.some(clip => clip.id === clipId));
export const laneOf = (lanes: Lanes, clipId: string): Clip[] => layerOf(lanes, clipId)?.clips ?? lanes.clips;

export const clipNumber = (lanes: Lanes, clipId: string) =>
  laneOf(lanes, clipId).findIndex(clip => clip.id === clipId) + 1;

const shownLayers = ({ layers }: Lanes) => layers.filter(({ visibility }) => visibility === 'shown');

export function clipShownAt(lanes: Lanes, bar: number): Clip {
  const above = shownLayers(lanes)
    .toReversed()
    .flatMap(layer => layer.clips)
    .find(clip => covers(clip, bar));
  return above ?? lanes.clips.find(clip => bar < clip.end) ?? lanes.clips[lanes.clips.length - 1];
}

const readyToShow = (clips: readonly Clip[]): ShownClip[] =>
  clips.map((clip, index) => {
    const { videoLead = 0, ...rest } = pinned(clips, index);
    return { ...rest, videoLead, sourceId: clip.id };
  });

function pieceOf(clip: ShownClip, { start, end }: Span, before: readonly ShownClip[]): ShownClip {
  if (Math.abs(start - clip.start) < SAME_BAR) return { ...clip, end };
  const pieces = before.filter(({ sourceId }) => sourceId === clip.id).length;
  return {
    ...clip,
    id: `${clip.id}~${pieces}`,
    start,
    end,
    trans: { ...(before.at(-1)?.trans ?? clip.trans) },
    videoLead: clip.videoLead + startSeconds(start) - startSeconds(clip.start),
  };
}

export function shownClips(lanes: Lanes): ShownClip[] {
  const main = readyToShow(lanes.clips);
  const above = shownLayers(lanes)
    .toReversed()
    .flatMap(layer => readyToShow(layer.clips));
  if (!above.length) return main;
  const song: Span = { start: main[0].start, end: main[main.length - 1].end };
  const edges = [...main, ...above]
    .flatMap(({ start, end }) => [start, end])
    .map(bar => clamp(bar, song.start, song.end))
    .sort((a, b) => a - b);
  const pieces: ShownClip[] = [];
  edges.slice(1).forEach((end, index) => {
    const start = pieces.at(-1)?.end ?? song.start;
    if (end - start < SAME_BAR) return;
    const middle = (edges[index] + end) / 2;
    const clip = above.find(each => covers(each, middle)) ?? main.find(each => middle < each.end);
    if (!clip) return;
    const last = pieces.at(-1);
    if (last?.sourceId === clip.id) last.end = end;
    else pieces.push(pieceOf(clip, { start, end }, pieces));
  });
  const sources = [...main, ...above];
  return pieces.map(piece => rayScenePart(piece, sources.find(({ id }) => id === piece.sourceId) ?? piece));
}

function roomsOn(clips: readonly Clip[]): Span[] {
  const starts = [BAR_START, ...clips.map(clip => clip.end)];
  const ends = [...clips.map(clip => clip.start), BAR_END];
  return starts
    .map((start, index) => ({ start, end: ends[index] }))
    .filter(({ start, end }) => end - start >= CLIP_MIN_BARS);
}

export function nearestRoom(clips: readonly Clip[], { start, end }: Span): Span | null {
  const length = end - start;
  const starts = roomsOn(clips)
    .filter(room => room.end - room.start >= length - SAME_BAR)
    .map(room => clamp(start, room.start, room.end - length))
    .sort((a, b) => Math.abs(a - start) - Math.abs(b - start));
  return starts.length ? { start: starts[0], end: starts[0] + length } : null;
}

function freeName(layers: readonly Layer[]): string {
  let count = layers.length + 1;
  while (layers.some(({ name }) => name === `Layer ${count}`)) count++;
  return `Layer ${count}`;
}

export function putOnLayer({ layers }: Lanes, layerId: string | null, clip: Clip) {
  const layer = layers.find(({ id }) => id === layerId);
  if (layer && !layer.clips.some(other => overlap(other, clip))) layer.clips = [...layer.clips, clip].sort(byStart);
  else layers.push({ id: uid('l'), name: freeName(layers), visibility: 'shown', clips: [clip] });
}

export function takeOffLayer(lanes: Lanes, clipId: string): Clip | null {
  const layer = layerOf(lanes, clipId);
  if (!layer) return null;
  pinContinuing(layer.clips);
  const clip = pinned(
    layer.clips,
    layer.clips.findIndex(({ id }) => id === clipId),
  );
  layer.clips = layer.clips.filter(({ id }) => id !== clipId);
  if (!layer.clips.length) lanes.layers = lanes.layers.filter(({ id }) => id !== layer.id);
  return clip;
}

export function liftOffMain(lanes: Lanes, clipId: string): Clip | null {
  const { clips } = lanes;
  const index = clips.findIndex(({ id }) => id === clipId);
  if (index < 0 || clips.length < 2) return null;
  const clip = pinned(clips, index);
  pinContinuing(clips);
  const after = clips.filter(({ id }) => id !== clipId);
  if (index > 0) after[index - 1].end = clip.end;
  else extendBack(after, clip.start);
  lanes.clips = after;
  return clip;
}

export function mergeIntoMain(project: Lanes & Pick<Project, 'anim'>, clip: Clip) {
  const covering: Layer = { id: '', name: '', visibility: 'shown', clips: [clip] };
  const placed = new Set<string>();
  const covered = project.clips;
  project.clips = shownClips({ clips: covered, layers: [covering] }).map(({ sourceId, ...piece }) => {
    if (!placed.has(sourceId)) {
      placed.add(sourceId);
      return { ...piece, id: sourceId };
    }
    const id = uid('c');
    copyOwnKeys(project, sourceId, id);
    return { ...piece, id };
  });
  for (const { id } of covered) if (!placed.has(id)) forgetOwnKeys(project, id);
}

export function spanOn(clips: readonly Clip[], start: number, bars: number): Span | null {
  const room = roomsOn(clips).find(each => covers(each, start));
  if (!room) return null;
  const from = Math.max(room.start, Math.min(start, room.end - CLIP_MIN_BARS));
  return { start: from, end: Math.min(room.end, from + bars) };
}
