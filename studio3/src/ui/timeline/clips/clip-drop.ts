import { LAYER_PHOTO_BARS, MAIN_LANE, NEW_LAYER_LANE } from '../../../constants.ts';
import { lengthOf, spotBeside, zoneAt, type ClipSpot, type Span } from '../../../model/arrange.ts';
import { nearestRoom, spanOn } from '../../../model/layers.ts';
import { BAR, BAR_END, BAR_START, clamp } from '../../../model/song.ts';
import type { Clip, Layer, MediaItem, SnapMode } from '../../../model/types.ts';
import { videoDuration } from '../../../model/video-trim.ts';
import type { Snapped } from '../../../model/snapping.ts';
import type { ClientPoint } from '../layout.ts';

export type ClipDrop = { kind: 'swap'; id: string } | { kind: 'move'; gap: number; bar: number };
export type PictureDrop =
  | { kind: 'replace'; id: string }
  | { kind: 'insert'; spot: ClipSpot; from: number; to: number }
  | { kind: 'layer'; layerId: string | null; from: number; to: number };

export interface Landing extends Span {
  lane: string;
}

const indexAt = (clips: readonly Clip[], bar: number) => {
  const index = clips.findIndex(clip => bar < clip.end);
  return index < 0 ? clips.length - 1 : index;
};

export function clipDropAt(clips: readonly Clip[], draggedId: string, bar: number): ClipDrop | null {
  const index = indexAt(clips, bar);
  const under = clips[index];
  if (under.id === draggedId) return null;
  const zone = zoneAt(under, bar);
  const gap = zone === 'after' ? index + 1 : index;
  const from = clips.findIndex(clip => clip.id === draggedId);
  if (zone === 'on' || gap === from || gap === from + 1) return { kind: 'swap', id: under.id };
  return { kind: 'move', gap, bar: zone === 'after' ? under.end : under.start };
}

export function pictureDropAt(clips: readonly Clip[], bar: number, snap: SnapMode): PictureDrop {
  const under = clips[indexAt(clips, bar)];
  const zone = zoneAt(under, bar);
  const spot = zone === 'on' ? null : spotBeside(clips, under.id, zone, snap);
  if (!spot) return { kind: 'replace', id: under.id };
  return spot.side === 'before'
    ? { kind: 'insert', spot, from: under.start, to: spot.cut }
    : { kind: 'insert', spot, from: spot.cut, to: under.end };
}

const barsOf = (item: MediaItem | undefined) => (item?.type === 'video' ? videoDuration(item) / BAR : LAYER_PHOTO_BARS);

export function layerDropAt(layer: Layer | null, bar: number, item: MediaItem | undefined): PictureDrop {
  const under = layer?.clips.find(clip => bar >= clip.start && bar < clip.end);
  if (under) return { kind: 'replace', id: under.id };
  const span = spanOn(layer?.clips ?? [], bar, barsOf(item));
  return span
    ? { kind: 'layer', layerId: layer?.id ?? null, from: span.start, to: span.end }
    : { kind: 'layer', layerId: null, from: bar, to: Math.min(BAR_END, bar + barsOf(item)) };
}

export function laneUnder({ clientX, clientY }: ClientPoint): string | null {
  const lane = document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>('[data-lane]');
  return lane?.dataset.lane ?? null;
}

export function landingOn(layers: readonly Layer[], lane: string, id: string, wanted: Span): Landing {
  const length = lengthOf(wanted);
  const start = clamp(wanted.start, BAR_START, BAR_END - length);
  const span = { start, end: start + length };
  if (lane === MAIN_LANE) return { lane, ...span };
  const others = layers.find(layer => layer.id === lane)?.clips.filter(clip => clip.id !== id);
  const room = others && nearestRoom(others, span);
  return room ? { lane, ...room } : { lane: NEW_LAYER_LANE, ...span };
}

export function snapSpan(snap: (bar: number) => Snapped, start: number, length: number): Snapped {
  const byStart = snap(start);
  const byEnd = snap(start + length);
  const endFits = byEnd.target !== undefined && byStart.target === undefined;
  return endFits ? { bar: byEnd.bar - length, target: byEnd.target } : byStart;
}
