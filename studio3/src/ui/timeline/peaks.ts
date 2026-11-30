import { useEffect, useState } from 'react';
import { SONG } from '../../model/song.ts';
import { PEAK_HZ } from '../../constants.ts';

let peaksPromise: Promise<Float32Array> | null = null;

function loadPeaks(): Promise<Float32Array> {
  peaksPromise ??= (async () => {
    const res = await fetch(SONG.audio);
    if (!res.ok) throw new Error('the song file is missing');
    const song = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await res.arrayBuffer());
    const n = Math.ceil(song.duration * PEAK_HZ);
    const out = new Float32Array(n * 2);
    const step = song.sampleRate / PEAK_HZ;
    const channels = Array.from({ length: song.numberOfChannels }, (_, c) => song.getChannelData(c));
    for (let i = 0; i < n; i++) {
      const a = Math.floor(i * step);
      const b = Math.min(song.length, Math.floor((i + 1) * step));
      let lo = 0;
      let hi = 0;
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

export function useSongPeaks() {
  const [peaks, setPeaks] = useState<Float32Array | null>(null);
  const [failed, setFailed] = useState(false);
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
