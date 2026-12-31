import { CLIP_MIN_BARS, SAME_BAR, SPLICE_EDGE_SHARE } from '../constants.ts';
import { forgetOwnKeys, ownPaths } from './own-settings.ts';
import { clipPath, scopeOf } from './param-path.ts';
import { MOTION_PARAMS, TRANS_LEN, uid } from './project.ts';
import { rayScenePart } from './ray-scene.ts';
import { BEATS_PER_BAR, clamp, snapBar } from './song.ts';
import type { Anim, Clip, Key, Project, SnapMode, Transition } from './types.ts';
import { pinContinuing, pinned, startingAt } from './video-sync.ts';

export interface Span {
  start: number;
  end: number;
}
export type ClipContent = Omit<Clip, 'id' | 'start' | 'end'>;
export interface ClipMotion {
  span: Span;
  tracks: Record<string, Key[]>;
  ownTracks: Record<string, Key[]>;
}
export interface CopiedClip {
  content: ClipContent;
  motion: ClipMotion;
  layerId: string | null;
}
export type ClipZone = 'before' | 'on' | 'after';
export interface ClipSpot {
  hostId: string;
  side: Exclude<ClipZone, 'on'>;
  cut: number;
}

export const FULL_TURN = 360;
export const TURNING_PATHS: ReadonlySet<string> = new Set(['motion.rotY', 'motion.rotX', 'motion.rotZ']);
const tidyBar = (bar: number) => Math.round(bar * 1e6) / 1e6;
export const lengthOf = (span: Span) => span.end - span.start;
const sameSpan = (a: Span, b: Span) => Math.abs(a.start - b.start) < SAME_BAR && Math.abs(a.end - b.end) < SAME_BAR;

export const softCut = (): Transition => ({
  kind: 'none',
  beats: TRANS_LEN.none,
  lead: 0,
  debris: null,
  accent: false,
});

function musicalSpan(clips: readonly Clip[], index: number): Span {
  const clip = clips[index];
  const start = index === 0 && clip.start < 0 && clip.end > 0 ? 0 : clip.start;
  const lastBeat = Math.floor(clip.end * BEATS_PER_BAR + SAME_BAR) / BEATS_PER_BAR;
  const endsOnBeat = index === clips.length - 1 && lastBeat - start >= CLIP_MIN_BARS;
  return { start, end: endsOnBeat ? lastBeat : clip.end };
}

function ownedKeys(keys: readonly Key[], clips: readonly Clip[], index: number): Key[] {
  const holdsBetween = (clip: Clip, from: number, to: number) =>
    keys.some(key => key.t > clip.start + from && key.t < clip.end + to);
  const ownsEnd = (at: number) => at === clips.length - 1 || holdsBetween(clips[at], -SAME_BAR, -SAME_BAR);
  const clip = clips[index];
  const ownsStart = index === 0 || !ownsEnd(index - 1) || holdsBetween(clip, SAME_BAR, SAME_BAR);
  const from = index === 0 ? -Infinity : clip.start + (ownsStart ? -SAME_BAR : SAME_BAR);
  const to = index === clips.length - 1 ? Infinity : clip.end + (ownsEnd(index) ? SAME_BAR : -SAME_BAR);
  return keys.filter(key => key.t > from && key.t < to);
}

function motionOf(anim: Anim, clips: readonly Clip[], index: number): ClipMotion {
  const tracks: Record<string, Key[]> = {};
  for (const { key: path } of MOTION_PARAMS) {
    const owned = ownedKeys(anim[path] ?? [], clips, index);
    if (owned.length) tracks[path] = owned.map(key => ({ ...key }));
  }
  return { span: musicalSpan(clips, index), tracks, ownTracks: ownTracksOf(anim, clips[index].id) };
}

export const ownTracksOf = (anim: Anim, clipId: string): Record<string, Key[]> =>
  Object.fromEntries(ownPaths(anim, clipId).map(path => [scopeOf(path).key, anim[path].map(key => ({ ...key }))]));

export const barWithin = (bar: number, from: Span, to: Span) =>
  tidyBar(to.start + clamp((bar - from.start) / lengthOf(from), 0, 1) * lengthOf(to));

export function fitKey(key: Key, from: Span, to: Span): Key {
  if (sameSpan(from, to)) return { ...key };
  const stretch = lengthOf(to) / lengthOf(from);
  return {
    ...key,
    t: barWithin(key.t, from, to),
    ...(key.speedIn === undefined ? {} : { speedIn: key.speedIn / stretch }),
    ...(key.speedOut === undefined ? {} : { speedOut: key.speedOut / stretch }),
  };
}

interface PlacedMotion {
  clipId: string;
  motion: ClipMotion;
  span: Span;
}

function layTrack(path: string, before: ReadonlyMap<string, string | undefined>, placed: PlacedMotion[]): Key[] {
  const laid: Key[] = [];
  const usedIds = new Set<string>();
  let turned = 0;
  let previousClip: string | undefined;
  for (const { clipId, motion, span } of placed) {
    const keys = motion.tracks[path];
    if (!keys) continue;
    if (TURNING_PATHS.has(path) && before.get(clipId) !== previousClip)
      turned = FULL_TURN * Math.round(((laid.at(-1)?.v ?? 0) - keys[0].v) / FULL_TURN);
    for (const key of keys) {
      const next = fitKey(key, motion.span, span);
      next.v += turned;
      const last = laid.at(-1);
      if (last && Math.abs(last.t - next.t) < SAME_BAR) {
        laid[laid.length - 1] = { ...next, id: last.id, i: last.i, speedIn: last.speedIn };
        continue;
      }
      if (usedIds.has(next.id)) next.id = uid('k');
      usedIds.add(next.id);
      laid.push(next);
    }
    previousClip = clipId;
  }
  return laid;
}

function previousHolders(path: string, clips: readonly Clip[], motions: ReadonlyMap<string, ClipMotion>) {
  const holders = clips.filter(clip => motions.get(clip.id)?.tracks[path]).map(clip => clip.id);
  return new Map(holders.map((id, index) => [id, holders[index - 1]]));
}

function carryMotion(p: Project, after: Clip[], arrived: ReadonlyMap<string, ClipMotion>, stayInPlace: boolean) {
  const own = new Map(p.clips.map((clip, index) => [clip.id, motionOf(p.anim, p.clips, index)]));
  const placed = after.flatMap((clip, index): PlacedMotion[] => {
    const motion = arrived.get(clip.id) ?? own.get(clip.id);
    return motion ? [{ clipId: clip.id, motion, span: stayInPlace ? motion.span : musicalSpan(after, index) }] : [];
  });
  for (const { key: path } of MOTION_PARAMS) {
    const laid = layTrack(path, previousHolders(path, p.clips, own), placed);
    if (laid.length) p.anim[path] = laid;
    else delete p.anim[path];
  }
  for (const { id } of p.clips) forgetOwnKeys(p, id);
  for (const { clipId, motion, span } of placed) layOwnTracks(p.anim, clipId, motion, span);
  p.clips = after;
}

export function layOwnTracks(anim: Anim, clipId: string, { span: from, ownTracks }: ClipMotion, to: Span) {
  for (const [key, keys] of Object.entries(ownTracks))
    anim[clipPath(clipId, key)] = keys.map(each => fitKey(each, from, to));
}

const NOTHING_ARRIVES: ReadonlyMap<string, ClipMotion> = new Map();

export function moveClip(p: Project, id: string, gap: number) {
  const from = p.clips.findIndex(clip => clip.id === id);
  if (from < 0 || gap === from || gap === from + 1) return;
  pinContinuing(p.clips);
  const first = p.clips[0];
  const songEnd = p.clips[p.clips.length - 1].end;
  const order = p.clips.map((clip, index) => ({ clip, length: lengthOf(musicalSpan(p.clips, index)) }));
  const [moved] = order.splice(from, 1);
  order.splice(gap > from ? gap - 1 : gap, 0, moved);
  let bar = musicalSpan(p.clips, 0).start;
  const after = order.map(({ clip, length }): Clip => {
    const start = bar;
    bar = tidyBar(bar + length);
    return { ...clip, start, end: bar };
  });
  const opener = after[0];
  opener.start = first.start;
  after[after.length - 1].end = songEnd;
  const formerOpener = after.find(clip => clip.id === first.id);
  if (formerOpener && formerOpener !== opener) [opener.trans, formerOpener.trans] = [formerOpener.trans, opener.trans];
  carryMotion(p, after, NOTHING_ARRIVES, false);
}

export function swapClips(p: Project, firstId: string, secondId: string) {
  const first = p.clips.find(clip => clip.id === firstId);
  const second = p.clips.find(clip => clip.id === secondId);
  if (!first || !second || first === second) return;
  pinContinuing(p.clips);
  const inSlot = (clip: Clip, slot: Clip): Clip => ({
    ...clip,
    start: slot.start,
    end: slot.end,
    trans: slot.trans,
  });
  const after = p.clips.map(slot => {
    if (slot.id === firstId) return inSlot(second, slot);
    return slot.id === secondId ? inSlot(first, slot) : slot;
  });
  carryMotion(p, after, NOTHING_ARRIVES, false);
}

export function removeClip(p: Project, id: string) {
  const index = p.clips.findIndex(clip => clip.id === id);
  if (index < 0 || p.clips.length < 2) return;
  const removed = p.clips[index];
  pinContinuing(p.clips);
  carryMotion(
    p,
    p.clips.filter(clip => clip.id !== id),
    NOTHING_ARRIVES,
    true,
  );
  if (index > 0) p.clips[index - 1].end = removed.end;
  else extendBack(p.clips, removed.start);
}

export function extendBack(clips: Clip[], start: number) {
  const [first] = clips;
  if (first.videoLead === undefined) first.start = start;
  else Object.assign(first, startingAt(clips, 0, start));
}

export function insertClip(p: Project, { hostId, side, cut }: ClipSpot, content: ClipContent, motion?: ClipMotion) {
  const id = uid('c');
  pinContinuing(p.clips);
  const after = p.clips.flatMap((clip, index): Clip[] => {
    if (clip.id !== hostId) return [clip];
    return side === 'before'
      ? [
          { ...content, id, start: clip.start, end: cut, trans: clip.trans },
          rayScenePart({ ...startingAt(p.clips, index, cut), trans: softCut() }, clip),
        ]
      : [rayScenePart({ ...clip, end: cut }, clip), { ...content, id, start: cut, end: clip.end }];
  });
  carryMotion(p, after, motion ? new Map([[id, withFreshIds(motion)]]) : NOTHING_ARRIVES, false);
  return id;
}

export function contentOf({ id: _id, start: _start, end: _end, ...content }: Clip): ClipContent {
  return structuredClone(content);
}

export function copyClip(p: Project, id: string): CopiedClip | null {
  const index = p.clips.findIndex(clip => clip.id === id);
  if (index < 0) return null;
  return { content: contentOf(pinned(p.clips, index)), motion: motionOf(p.anim, p.clips, index), layerId: null };
}

export const withFreshIds = (motion: ClipMotion): ClipMotion => ({
  ...motion,
  ownTracks: Object.fromEntries(
    Object.entries(motion.ownTracks).map(([key, keys]) => [key, keys.map(each => ({ ...each, id: uid('k') }))]),
  ),
});

export const pictureContent = (subject: string): ClipContent => ({
  subject,
  camera: 'float',
  look: 'colour',
  trans: softCut(),
});

export const roomFor = (clip: Clip, cut: number) =>
  cut - clip.start >= CLIP_MIN_BARS && clip.end - cut >= CLIP_MIN_BARS;

export function spotBeside(
  clips: readonly Clip[],
  hostId: string,
  side: ClipSpot['side'],
  snap: SnapMode,
): ClipSpot | null {
  const index = clips.findIndex(clip => clip.id === hostId);
  if (index < 0) return null;
  const { start, end } = musicalSpan(clips, index);
  const middle = (start + end) / 2;
  const cut = [snapBar(middle, snap), middle].find(bar => roomFor(clips[index], bar));
  return cut === undefined ? null : { hostId, side, cut };
}

export function spotAt(clips: readonly Clip[], bar: number, snap: SnapMode): ClipSpot | null {
  const cut = snapBar(bar, snap);
  const host = clips.find(clip => cut < clip.end - SAME_BAR) ?? clips[clips.length - 1];
  if (roomFor(host, cut)) return { hostId: host.id, side: 'after', cut };
  return spotBeside(clips, host.id, cut - host.start < CLIP_MIN_BARS ? 'before' : 'after', snap);
}

export function zoneAt(clip: Clip, bar: number): ClipZone {
  const share = (bar - clip.start) / (clip.end - clip.start);
  if (share < SPLICE_EDGE_SHARE) return 'before';
  return share > 1 - SPLICE_EDGE_SHARE ? 'after' : 'on';
}

export const motionKeysAt = (anim: Anim, bar: number): string[] =>
  MOTION_PARAMS.flatMap(({ key: path }) =>
    (anim[path] ?? []).filter(key => Math.abs(key.t - bar) < SAME_BAR).map(key => key.id),
  );
