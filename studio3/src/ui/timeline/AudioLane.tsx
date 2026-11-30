/* the audio track: the song's waveform on the same time axis as the clips; drag on it to scrub */
import { useEffect, useRef } from 'react';
import { BAR_START, BAR_END, barT, clamp } from '../../model/song.ts';
import { prepCanvas } from './canvas.ts';
import { LANE, type NumFn } from './layout.ts';
import { PEAK_HZ, useSongPeaks } from './peaks.ts';
import type { ScrubHandlers } from './useScrub.ts';
import { LaneHead } from './LaneHead.tsx';

export function AudioLane({
  toX,
  toBar,
  width,
  scrub,
}: {
  toX: NumFn;
  toBar: NumFn;
  width: number;
  scrub: ScrubHandlers;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null),
    { peaks, failed } = useSongPeaks();
  useEffect(() => {
    if (!canvasRef.current) return;
    const H = LANE.audio,
      ctx = prepCanvas(canvasRef.current, width, H),
      mid = H / 2 + 5,
      amp = H / 2 - 9;
    ctx.fillStyle = 'rgba(255,255,255,.07)';
    ctx.fillRect(toX(BAR_START), mid, toX(BAR_END) - toX(BAR_START), 1);
    if (!peaks) return;
    const n = peaks.length / 2;
    ctx.fillStyle = 'rgba(100,180,255,.65)';
    /* one column per px: the min/max over every peak that falls inside it */
    for (let px = Math.floor(toX(BAR_START)); px < toX(BAR_END); px++) {
      const first = clamp(Math.floor(barT(toBar(px)) * PEAK_HZ), 0, n - 1),
        end = clamp(Math.ceil(barT(toBar(px + 1)) * PEAK_HZ), first + 1, n);
      let lo = 0,
        hi = 0;
      for (let i = first; i < end; i++) {
        if (peaks[2 * i] < lo) lo = peaks[2 * i];
        if (peaks[2 * i + 1] > hi) hi = peaks[2 * i + 1];
      }
      ctx.fillRect(px, mid - hi * amp, 1, Math.max(1, (hi - lo) * amp));
    }
  }, [toX, toBar, width, peaks]);
  return (
    <div className="lane audio" style={{ height: LANE.audio }} title="The song · drag to scrub" {...scrub}>
      <LaneHead
        title="Audio"
        tone="audio"
        meta={failed ? 'could not load the song' : peaks ? 'the song' : 'loading…'}
        hint="The song · drag to scrub"
      />
      <canvas ref={canvasRef} />
    </div>
  );
}
