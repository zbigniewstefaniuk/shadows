import { createContext, use } from 'react';
import type { VideoPart } from '../../../model/video-part.ts';
import type { Clip, MediaItem } from '../../../model/types.ts';

export interface PartOfVideo {
  readonly clip: Clip;
  readonly item: MediaItem;
  readonly part: VideoPart;
  readonly playFrom: (start: number, speed?: number) => void;
}

export const VideoPartContext = createContext<PartOfVideo | null>(null);

export function useVideoPart(): PartOfVideo {
  const value = use(VideoPartContext);
  if (!value) throw new Error('This belongs inside a scene video.');
  return value;
}
