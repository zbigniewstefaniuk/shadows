import { queryOptions, useQuery } from '@tanstack/react-query';
import { SONG } from '../../model/song.ts';
import { send } from '../../server/request.ts';
import { contourOf, peaksOf } from '../../server/sounds.ts';

const peaksQuery = (audioUrl: string) =>
  queryOptions({
    queryKey: ['song-peaks', audioUrl],
    queryFn: async () => {
      const audio = await (await send(audioUrl)).arrayBuffer();
      const peaks = peaksOf(await new OfflineAudioContext(1, 1, 44100).decodeAudioData(audio));
      return { peaks, contour: contourOf(peaks) };
    },
    enabled: audioUrl !== '',
    staleTime: Infinity,
    gcTime: Infinity,
  });

export function useSongPeaks() {
  const { data, isError: failed } = useQuery(peaksQuery(SONG.audio));
  return { peaks: data?.peaks, contour: data?.contour, failed };
}
