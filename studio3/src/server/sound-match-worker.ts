import { matchSound, type SoundMatch } from '../model/sound-match.ts';

export interface MatchRequest {
  readonly clip: Float32Array;
  readonly song: Float32Array;
}

self.addEventListener('message', ({ data }: MessageEvent<MatchRequest>) => {
  const match: SoundMatch = matchSound(data.clip, data.song);
  postMessage(match);
});
