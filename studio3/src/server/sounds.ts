import { queryOptions } from '@tanstack/react-query';
import { PEAK_HZ, SOUND_CONTOUR, SOUND_RATE } from '../constants.ts';
import { send } from './request.ts';

export interface Sound {
  readonly buffer: AudioBuffer;
  readonly contour: Float32Array;
}

export function peaksOf(sound: AudioBuffer): Float32Array {
  const count = Math.ceil(sound.duration * PEAK_HZ);
  const peaks = new Float32Array(count * 2);
  const step = sound.sampleRate / PEAK_HZ;
  const channels = Array.from({ length: sound.numberOfChannels }, (_, c) => sound.getChannelData(c));
  for (let i = 0; i < count; i++) {
    const from = Math.floor(i * step);
    const to = Math.min(sound.length, Math.floor((i + 1) * step));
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

export function contourOf(peaks: Float32Array): Float32Array {
  const levels = Float32Array.from({ length: peaks.length / 2 }, (_, i) => Math.max(-peaks[2 * i], peaks[2 * i + 1]));
  const reach = Math.round((SOUND_CONTOUR.windowS * PEAK_HZ) / 2);
  const loudest = levels.reduce((top, level) => Math.max(top, level), Number.EPSILON);
  return levels.map((level, i) => {
    let low = level;
    let high = level;
    for (let k = Math.max(0, i - reach); k < Math.min(levels.length, i + reach); k++) {
      if (levels[k] < low) low = levels[k];
      if (levels[k] > high) high = levels[k];
    }
    const standsOut = high > low ? (level - low) / (high - low) : 0;
    const { quietShare } = SOUND_CONTOUR;
    return (high / loudest) * (quietShare + (1 - quietShare) * standsOut * standsOut);
  });
}

export async function decodeSound(url: string, sampleRate: number): Promise<AudioBuffer | null> {
  const file = await (await send(url)).arrayBuffer();
  try {
    return await new OfflineAudioContext(1, 1, sampleRate).decodeAudioData(file);
  } catch {
    return null;
  }
}

export const videoSoundQuery = (src: string) =>
  queryOptions({
    queryKey: ['video-sound', src],
    queryFn: async (): Promise<Sound | null> => {
      const buffer = await decodeSound(`/${src}`, SOUND_RATE);
      return buffer && { buffer, contour: contourOf(peaksOf(buffer)) };
    },
    staleTime: Infinity,
    gcTime: Infinity,
  });
