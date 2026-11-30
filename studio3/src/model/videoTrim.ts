import { VIDEO_END_GUARD, VIDEO_FALLBACK_SECONDS, VIDEO_MIN_SPAN } from '../constants.ts';
import { clamp } from './song.ts';
import type { MediaItem, VideoTrim } from './types.ts';

export const videoDuration = (item: MediaItem | undefined): number =>
  Math.max(VIDEO_MIN_SPAN, item?.duration || VIDEO_FALLBACK_SECONDS) - VIDEO_END_GUARD;

export interface PlayedSpan {
  readonly skip: number;
  readonly length: number;
}

export function playedSpan(duration: number, trim: VideoTrim | undefined): PlayedSpan {
  const skip = clamp(trim?.start ?? 0, 0, Math.max(0, duration - VIDEO_MIN_SPAN));
  const length = Math.max(VIDEO_MIN_SPAN, duration - skip - (trim?.end ?? 0));
  return { skip, length };
}

export function fitTrim(duration: number, trim: VideoTrim): VideoTrim {
  const start = clamp(trim.start, 0, Math.max(0, duration - VIDEO_MIN_SPAN));
  const end = clamp(trim.end, 0, Math.max(0, duration - start - VIDEO_MIN_SPAN));
  return { start, end };
}
