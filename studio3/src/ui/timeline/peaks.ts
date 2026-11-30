/* ---------- the song's waveform: decoded once into min/max peaks ---------- */
import { useEffect, useState } from 'react';
import { SONG } from '../../model/song.ts';

export const PEAK_HZ = 200;
let peaksPromise: Promise<Float32Array> | null = null;

/** min/max pairs, PEAK_HZ per second of the song (the same file the player uses) */
function loadPeaks(): Promise<Float32Array> {
  peaksPromise ??= (async () => {
    const res = await fetch(SONG.audio);
    if (!res.ok) throw new Error('the song file is missing');
    const song = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await res.arrayBuffer());
    const n = Math.ceil(song.duration * PEAK_HZ),
      out = new Float32Array(n * 2),
      step = song.sampleRate / PEAK_HZ,
      channels = Array.from({ length: song.numberOfChannels }, (_, c) => song.getChannelData(c));
    for (let i = 0; i < n; i++) {
      const a = Math.floor(i * step),
        b = Math.min(song.length, Math.floor((i + 1) * step));
      let lo = 0,
        hi = 0;
      for (const data of channels)
        for (let s = a; s < b; s++) {
          const v = data[s];
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
      out[2 * i] = lo;
      out[2 * i + 1] = hi;
    }
    return out;
  })();
  return peaksPromise;
}

/** the song's peaks once decoded (null until then); `failed` if the song couldn't be loaded */
export function useSongPeaks() {
  const [peaks, setPeaks] = useState<Float32Array | null>(null),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    loadPeaks().then(
      p => {
        if (live) setPeaks(p);
      },
      () => {
        if (live) setFailed(true);
      },
    );
    return () => {
      live = false;
    };
  }, []);
  return { peaks, failed };
}
