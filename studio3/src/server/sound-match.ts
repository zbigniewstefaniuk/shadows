import { queryOptions } from '@tanstack/react-query';
import { SOUND_RATE } from '../constants.ts';
import type { SoundMatch } from '../model/sound-match.ts';
import { queryClient } from './client.ts';
import type { MatchRequest } from './sound-match-worker.ts';
import { decodeSound, videoSoundQuery } from './sounds.ts';

function mono(sound: AudioBuffer): Float32Array {
  const mixed = new Float32Array(sound.length);
  for (let c = 0; c < sound.numberOfChannels; c++) {
    const channel = sound.getChannelData(c);
    for (let i = 0; i < mixed.length; i++) mixed[i] += channel[i] / sound.numberOfChannels;
  }
  return mixed;
}

function matchInWorker(request: MatchRequest): Promise<SoundMatch> {
  const worker = new Worker(new URL('./sound-match-worker.ts', import.meta.url), { type: 'module' });
  return new Promise<SoundMatch>((resolve, reject) => {
    worker.addEventListener('message', ({ data }: MessageEvent<SoundMatch>) => resolve(data));
    worker.addEventListener('error', event => reject(new Error(event.message)));
    worker.postMessage(request, [request.clip.buffer, request.song.buffer]);
  }).finally(() => worker.terminate());
}

export const soundMatchQuery = (videoSrc: string, songUrl: string) =>
  queryOptions({
    queryKey: ['sound-match', videoSrc, songUrl],
    queryFn: async (): Promise<SoundMatch | null> => {
      const [clip, song] = await Promise.all([
        queryClient.ensureQueryData(videoSoundQuery(videoSrc)),
        decodeSound(songUrl, SOUND_RATE),
      ]);
      return clip && song && matchInWorker({ clip: mono(clip.buffer), song: mono(song) });
    },
    enabled: songUrl !== '',
    staleTime: Infinity,
    gcTime: Infinity,
  });
