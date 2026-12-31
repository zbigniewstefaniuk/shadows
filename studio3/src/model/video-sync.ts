import { SAME_BAR } from '../constants.ts';
import { BAR, BAR_START, barT } from './song.ts';
import type { Clip, VideoTrim } from './types.ts';
import type { PlayedSpan } from './video-trim.ts';

interface VideoStart {
  readonly lead: number;
  readonly trim: VideoTrim | undefined;
}

export const startSeconds = (bar: number) => (bar <= BAR_START + SAME_BAR ? 0 : barT(bar));

export function videoStartOf(clips: readonly Clip[], index: number): VideoStart {
  const clip = clips[index];
  const previous = clips[index - 1];
  const continues =
    clip.videoLead === undefined &&
    previous?.subject === clip.subject &&
    Math.abs(previous.end - clip.start) < SAME_BAR;
  if (!continues) return { lead: clip.videoLead ?? BAR, trim: clip.videoTrim };
  const { lead, trim } = videoStartOf(clips, index - 1);
  return { lead: lead + startSeconds(clip.start) - startSeconds(previous.start), trim };
}

export function pinned(clips: readonly Clip[], index: number): Clip {
  const { lead, trim } = videoStartOf(clips, index);
  const { videoTrim: _videoTrim, ...clip } = clips[index];
  return { ...clip, videoLead: lead, ...(trim ? { videoTrim: trim } : {}) };
}

export function startingAt(clips: readonly Clip[], index: number, start: number): Clip {
  const clip = pinned(clips, index);
  const lead = (clip.videoLead ?? 0) + startSeconds(start) - startSeconds(clip.start);
  return { ...clip, start, videoLead: lead };
}

export function pinContinuing(clips: Clip[]) {
  clips.forEach((clip, index) => {
    if (clip.videoLead === undefined && clips[index - 1]?.subject === clip.subject)
      Object.assign(clip, pinned(clips, index));
  });
}

export function videoTimeAt({ skip, length }: PlayedSpan, lead: number, secondsIntoClip: number): number {
  const intoLoop = (lead + secondsIntoClip) % length;
  return skip + (intoLoop < 0 ? intoLoop + length : intoLoop);
}
