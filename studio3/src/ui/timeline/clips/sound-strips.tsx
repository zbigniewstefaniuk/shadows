import { CLIP_SOUND, PEAK_HZ } from '../../../constants.ts';
import { type ClipVideo, clipVideoOf } from '../../../model/clip-video.ts';
import { BAR_START, barT, clamp } from '../../../model/song.ts';
import type { Clip } from '../../../model/types.ts';
import { startSeconds } from '../../../model/video-sync.ts';
import { useMedia } from '../../../server/media.ts';
import { useSoundsOf, type HeardClip } from '../../use-clip-sound.ts';
import type { LaneView } from '../canvas.ts';
import { LaneCanvas, type DrawLane } from '../lane-canvas.tsx';
import { useSongPeaks } from '../peaks.ts';

const COLORS = {
  ground: 'rgba(8,9,12,.78)',
  clip: 'rgba(255,190,92,.95)',
  song: 'rgba(100,180,255,.9)',
  axis: 'rgba(255,255,255,.22)',
  restart: 'rgba(255,255,255,.6)',
} as const;

function highestIn(contour: Float32Array, from: number, to: number): number {
  const first = clamp(Math.floor(from * PEAK_HZ), 0, contour.length - 1);
  const end = clamp(Math.ceil(to * PEAK_HZ), first + 1, contour.length);
  let top = 0;
  for (let i = first; i < end; i++) if (contour[i] > top) top = contour[i];
  return top;
}

interface Strip {
  readonly top: number;
  readonly clips: readonly Clip[];
  readonly song: Float32Array | undefined;
}
interface HeardVideo {
  readonly heard: HeardClip;
  readonly video: ClipVideo;
}

function drawStrip(
  ctx: CanvasRenderingContext2D,
  view: LaneView,
  strip: Strip,
  index: number,
  { heard, video }: HeardVideo,
) {
  const { clips, song, top } = strip;
  const { start, end } = clips[index];
  const left = Math.max(view.toX(Math.max(start, BAR_START)) + CLIP_SOUND.inset, view.from);
  const right = Math.min(view.toX(end) - CLIP_SOUND.inset, view.to);
  if (right <= left) return;
  const half = CLIP_SOUND.height / 2;
  const startsAt = startSeconds(start);
  const step = barT(view.toBar(1)) - barT(view.toBar(0));
  ctx.fillStyle = COLORS.ground;
  ctx.fillRect(left, top, right - left, CLIP_SOUND.height);
  let before = -Infinity;
  for (let px = Math.floor(left); px < right; px++) {
    const t = barT(view.toBar(px));
    const videoTime = video.secondAt(t - startsAt);
    const up = highestIn(heard.sound.contour, videoTime, videoTime + step) * half;
    ctx.fillStyle = COLORS.clip;
    ctx.fillRect(px, top + half - up, 1, up);
    if (song) {
      ctx.fillStyle = COLORS.song;
      ctx.fillRect(px, top + half, 1, highestIn(song, t, t + step) * half);
    }
    if (videoTime < before) {
      ctx.fillStyle = COLORS.restart;
      ctx.fillRect(px, top, 1, CLIP_SOUND.height);
    }
    before = videoTime;
  }
  ctx.fillStyle = COLORS.axis;
  ctx.fillRect(left, top + half, right - left, 1);
}

export function SoundStrips({ clips, height }: { clips: readonly Clip[]; height: number }) {
  const sounds = useSoundsOf(clips);
  const media = useMedia();
  const { contour: song } = useSongPeaks();
  if (!sounds.size) return null;
  const strip: Strip = { top: height - CLIP_SOUND.bottom - CLIP_SOUND.height, clips, song };
  const draw: DrawLane = (ctx, view) =>
    clips.forEach((_clip, index) => {
      const video = clipVideoOf(media, clips, index);
      const heard = video && sounds.get(video.item.id);
      if (heard) drawStrip(ctx, view, strip, index, { heard, video });
    });
  return <LaneCanvas height={height} draw={draw} />;
}
