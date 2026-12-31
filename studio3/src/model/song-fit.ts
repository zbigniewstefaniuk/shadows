import { CLIP_MIN_BARS, CUT_SHIFT_SHARE, LAST_CLIP_KEPT_SHARE } from '../constants.ts';
import { barWithin, fitKey, lengthOf, type Span } from './arrange.ts';
import { clamp, songSections, type SongMap } from './song.ts';
import type { Key, Project } from './types.ts';

export type SongFit = 'kept' | 'squeezed';

function songSpan(map: SongMap, seconds: number): Span {
  const sections = songSections(map, seconds);
  return { start: sections[0][0], end: sections[sections.length - 1][1] };
}

function squeezedEdges(clips: Span[], from: Span, to: Span, beatsPerBar: number): number[] {
  const share = lengthOf(to) / lengthOf(from);
  const edges = [to.start];
  clips.slice(1).forEach((clip, index) => {
    const shorter = Math.min(lengthOf(clips[index]), lengthOf(clip)) * share;
    const grid = [1, 1 / beatsPerBar].find(step => step <= shorter * CUT_SHIFT_SHARE);
    const bar = barWithin(clip.start, from, to);
    const onGrid = grid ? Math.round(bar / grid) * grid : bar;
    const latest = to.end - CLIP_MIN_BARS * (clips.length - 1 - index);
    edges.push(clamp(onGrid, edges[index] + CLIP_MIN_BARS, latest));
  });
  return [...edges, to.end];
}

function squeeze(p: Project, whole: Span, song: Span, beatsPerBar: number) {
  const before = p.clips.map(({ start, end }): Span => ({ start, end }));
  const edges = squeezedEdges(before, whole, song, beatsPerBar);
  const after = before.map((_span, index): Span => ({ start: edges[index], end: edges[index + 1] }));
  const slotAt = (bar: number) => {
    const index = before.findIndex(span => bar < span.end);
    return index < 0 ? before.length - 1 : index;
  };
  const moveBar = (bar: number) => barWithin(bar, before[slotAt(bar)], after[slotAt(bar)]);
  const moveKey = (key: Key) => fitKey(key, before[slotAt(key.t)], after[slotAt(key.t)]);

  p.clips.forEach((clip, index) => Object.assign(clip, after[index]));
  for (const layer of p.layers)
    layer.clips.forEach(clip => Object.assign(clip, { start: moveBar(clip.start), end: moveBar(clip.end) }));
  for (const path of Object.keys(p.anim)) p.anim[path] = p.anim[path].map(moveKey);
  for (const emitter of p.emitters) {
    emitter.start = moveBar(emitter.start);
    emitter.end = moveBar(emitter.end);
    emitter.burstAt = moveBar(emitter.burstAt);
  }
  const fadeFrom = p.scene.fadeStart - 1;
  const fadeTo = moveBar(fadeFrom + p.scene.fadeLen);
  p.scene.fadeStart = moveBar(fadeFrom) + 1;
  p.scene.fadeLen = fadeTo - moveBar(fadeFrom);
}

export function fitToSong(p: Project, map: SongMap, seconds: number): SongFit {
  const song = songSpan(map, seconds);
  const first = p.clips[0];
  const last = p.clips[p.clips.length - 1];
  if (song.end - last.start < lengthOf(last) * LAST_CLIP_KEPT_SHARE) {
    squeeze(p, { start: first.start, end: last.end }, song, map.beatsPerBar);
    return 'squeezed';
  }
  first.start = song.start;
  last.end = song.end;
  for (const layer of p.layers) {
    for (const clip of layer.clips) clip.end = Math.min(clip.end, song.end);
    layer.clips = layer.clips.filter(clip => lengthOf(clip) >= CLIP_MIN_BARS);
  }
  p.layers = p.layers.filter(({ clips }) => clips.length > 0);
  return 'kept';
}
