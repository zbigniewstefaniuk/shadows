import { useQueries, useQuery } from '@tanstack/react-query';
import { sceneVideo, subjectVideo } from '../model/clip-video.ts';
import type { Clip, MediaItem } from '../model/types.ts';
import { useMedia } from '../server/media.ts';
import { videoSoundQuery, type Sound } from '../server/sounds.ts';

export interface HeardClip {
  readonly item: MediaItem;
  readonly sound: Sound;
}

type Shown = Pick<Clip, 'subject' | 'rayScene'>;

export function useVideoSound(video: MediaItem | undefined) {
  const query = useQuery({ ...videoSoundQuery(video?.src ?? ''), enabled: video !== undefined });
  return { sound: query.data, state: query.status };
}

function soundQueryOf(media: readonly MediaItem[], clip: Shown) {
  const subject = subjectVideo(media, clip);
  const item = subject ?? sceneVideo(media, clip);
  return item && { item, query: { ...videoSoundQuery(item.src), enabled: subject !== undefined } };
}

export function useSoundsOf(clips: readonly Shown[]): ReadonlyMap<string, HeardClip> {
  const media = useMedia();
  const asked = new Map<string, NonNullable<ReturnType<typeof soundQueryOf>>>();
  for (const clip of clips) {
    const wanted = soundQueryOf(media, clip);
    if (wanted && (wanted.query.enabled || !asked.has(wanted.item.id))) asked.set(wanted.item.id, wanted);
  }
  const videos = [...asked.values()];
  return useQueries({
    queries: videos.map(({ query }) => query),
    combine: results =>
      new Map(
        results.flatMap(({ data }, index): [string, HeardClip][] => {
          const { item } = videos[index];
          return data ? [[item.id, { item, sound: data }]] : [];
        }),
      ),
  });
}
