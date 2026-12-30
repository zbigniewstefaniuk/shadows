import { spotBeside, zoneAt, type ClipSpot } from '../../../model/arrange.ts';
import type { Clip, SnapMode } from '../../../model/types.ts';

export type ClipDrop = { kind: 'swap'; id: string } | { kind: 'move'; gap: number; bar: number };
export type PictureDrop =
  | { kind: 'replace'; id: string }
  | { kind: 'insert'; spot: ClipSpot; from: number; to: number };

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
