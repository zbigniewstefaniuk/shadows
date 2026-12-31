import { BAR_START, BAR_END, SONG, barT, clamp } from '../../model/song.ts';
import { LANE_HEIGHT, PEAK_HZ } from '../../constants.ts';
import type { LaneView } from './canvas.ts';
import { LaneCanvas, type DrawLane } from './lane-canvas.tsx';
import { LaneHead } from './lane-head.tsx';
import { useSongPeaks } from './peaks.ts';
import { useTimeline } from './timeline-context.ts';

type Peaks = ReturnType<typeof useSongPeaks>['peaks'];

function drawPeaks(ctx: CanvasRenderingContext2D, { toX, toBar, from, to }: LaneView, peaks: Peaks) {
  const height = LANE_HEIGHT.audio;
  const mid = height / 2 + 5;
  const amp = height / 2 - 9;
  ctx.fillStyle = 'rgba(255,255,255,.07)';
  ctx.fillRect(toX(BAR_START), mid, toX(BAR_END) - toX(BAR_START), 1);
  if (!peaks) return;
  const count = peaks.length / 2;
  const end = Math.min(toX(BAR_END), to);
  ctx.fillStyle = 'rgba(100,180,255,.65)';
  for (let px = Math.max(Math.floor(toX(BAR_START)), from); px < end; px++) {
    const firstPeak = clamp(Math.floor(barT(toBar(px)) * PEAK_HZ), 0, count - 1);
    const lastPeak = clamp(Math.ceil(barT(toBar(px + 1)) * PEAK_HZ), firstPeak + 1, count);
    let lo = 0;
    let hi = 0;
    for (let i = firstPeak; i < lastPeak; i++) {
      if (peaks[2 * i] < lo) lo = peaks[2 * i];
      if (peaks[2 * i + 1] > hi) hi = peaks[2 * i + 1];
    }
    ctx.fillRect(px, mid - hi * amp, 1, Math.max(1, (hi - lo) * amp));
  }
}

function audioState(peaks: Peaks, failed: boolean): string {
  if (!SONG.audio) return 'no song';
  if (failed) return 'could not load the song';
  return peaks ? 'the song' : 'loading…';
}

export function AudioLane() {
  const { scrub } = useTimeline();
  const { peaks, failed } = useSongPeaks();
  const draw: DrawLane = (ctx, view) => drawPeaks(ctx, view, peaks);
  return (
    <div className="lane audio" style={{ height: LANE_HEIGHT.audio }} title="The song · drag to scrub" {...scrub}>
      <LaneHead title="Audio" tone="audio" meta={audioState(peaks, failed)} hint="The song · drag to scrub" />
      <LaneCanvas height={LANE_HEIGHT.audio} draw={draw} />
    </div>
  );
}
