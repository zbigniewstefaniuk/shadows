import { CLIP_MIN_BARS, LAST_CLIP_KEPT_SHARE } from '../constants.ts';
import { barWithin, fitKey, lengthOf, type Span } from './arrange.ts';
import { songSections, type SongMap } from './song.ts';
import type { Key, Project } from './types.ts';

export type SongFit = 'kept' | 'squeezed';

function songSpan(map: SongMap, seconds: number): Span {
  const sections = songSections(map, seconds);
  return { start: sections[0][0], end: sections[sections.length - 1][1] };
}

function squeezedCuts(cuts: number[], from: Span, to: Span, beatsPerBar: number): number[] {
  let previous = to.start;
  return cuts.map(cut => {
    const bar = barWithin(cut, from, to);
    const fits = (at: number) => at - previous >= CLIP_MIN_BARS && to.end - at >= CLIP_MIN_BARS;
    const onGrid = [Math.round(bar), Math.round(bar * beatsPerBar) / beatsPerBar].find(fits);
    previous = onGrid ?? previous + CLIP_MIN_BARS;
    return previous;
  });
}

function squeeze(p: Project, whole: Span, song: Span, beatsPerBar: number) {
  const before = p.clips.map(({ start, end }): Span => ({ start, end }));
  const cuts = before.slice(1).map(({ start }) => start);
  const edges = [song.start, ...squeezedCuts(cuts, whole, song, beatsPerBar), song.end];
  const after = before.map((_span, index): Span => ({ start: edges[index], end: edges[index + 1] }));
  const slotAt = (bar: number) => {
    const index = before.findIndex(span => bar < span.end);
    return index < 0 ? before.length - 1 : index;
  };
  const moveBar = (bar: number) => barWithin(bar, before[slotAt(bar)], after[slotAt(bar)]);
  const moveKey = (key: Key) => fitKey(key, before[slotAt(key.t)], after[slotAt(key.t)]);

  p.clips.forEach((clip, index) => Object.assign(clip, after[index]));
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
  return 'kept';
}
