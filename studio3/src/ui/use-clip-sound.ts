import { useQueries, useQuery } from '@tanstack/react-query';
import type { Clip, MediaItem } from '../model/types.ts';
import { useMedia } from '../server/media.ts';
import { videoSoundQuery, type Sound } from '../server/sounds.ts';

export interface HeardClip {
  readonly item: MediaItem;
  readonly sound: Sound;
}

const videoOf = (media: readonly MediaItem[], { subject }: Pick<Clip, 'subject'>) =>
  media.find(({ id, type }) => type === 'video' && id === subject);

export function useVideoSound(clip: Pick<Clip, 'subject'>) {
  const video = videoOf(useMedia(), clip);
  const query = useQuery({ ...videoSoundQuery(video?.src ?? ''), enabled: video !== undefined });
  return { video, sound: query.data, state: query.status };
}

export const useClipSound = (clip: Pick<Clip, 'subject'>) => useVideoSound(clip).sound ?? null;

export function useSoundsOf(clips: readonly Clip[]): ReadonlyMap<string, HeardClip> {
  const media = useMedia();
  const videos = [...new Set(clips.map(clip => videoOf(media, clip)))].filter(item => item !== undefined);
  return useQueries({
    queries: videos.map(({ src }) => videoSoundQuery(src)),
    combine: results =>
      new Map(
        results.flatMap(({ data }, index): [string, HeardClip][] =>
          data ? [[videos[index].id, { item: videos[index], sound: data }]] : [],
        ),
      ),
  });
}
