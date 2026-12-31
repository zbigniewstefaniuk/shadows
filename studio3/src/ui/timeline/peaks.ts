import { queryOptions, useQuery } from '@tanstack/react-query';
import { PEAK_HZ } from '../../constants.ts';
import { SONG } from '../../model/song.ts';
import { send } from '../../server/request.ts';

function peaksOf(song: AudioBuffer): Float32Array {
  const count = Math.ceil(song.duration * PEAK_HZ);
  const peaks = new Float32Array(count * 2);
  const step = song.sampleRate / PEAK_HZ;
  const channels = Array.from({ length: song.numberOfChannels }, (_, c) => song.getChannelData(c));
  for (let i = 0; i < count; i++) {
    const from = Math.floor(i * step);
    const to = Math.min(song.length, Math.floor((i + 1) * step));
    let low = 0;
    let high = 0;
    for (const data of channels)
      for (let s = from; s < to; s++) {
        const value = data[s];
        if (value < low) low = value;
        if (value > high) high = value;
      }
    peaks[2 * i] = low;
    peaks[2 * i + 1] = high;
  }
  return peaks;
}

const peaksQuery = (audioUrl: string) =>
  queryOptions({
    queryKey: ['song-peaks', audioUrl],
    queryFn: async () => {
      const audio = await (await send(audioUrl)).arrayBuffer();
      return peaksOf(await new OfflineAudioContext(1, 1, 44100).decodeAudioData(audio));
    },
    enabled: audioUrl !== '',
    staleTime: Infinity,
    gcTime: Infinity,
  });

export function useSongPeaks() {
  const { data: peaks, isError: failed } = useQuery(peaksQuery(SONG.audio));
  return { peaks, failed };
}
