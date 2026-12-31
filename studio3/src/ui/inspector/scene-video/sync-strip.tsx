import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { PEAK_HZ, VIDEO_PART } from '../../../constants.ts';
import { BEAT, BEATS_PER_BAR, clamp, T0 } from '../../../model/song.ts';
import { fitStart, secondsShown, type VideoPart } from '../../../model/video-part.ts';
import { usePlay } from '../../../store.ts';
import { captureDrag } from '../../timeline/pointer.ts';
import { useSongPeaks } from '../../timeline/peaks.ts';
import { useElementWidth } from '../../timeline/use-element-width.ts';
import { useVideoSound } from '../../use-clip-sound.ts';
import { createFramePainter, evenTimes, openVideo, type ShowFrames } from '../video-frames.ts';
import { useVideoPart } from './video-part-context.ts';

const { frames, frameHeight, height } = VIDEO_PART;
const COLORS = {
  bar: 'rgba(255,255,255,.75)',
  beat: 'rgba(255,255,255,.22)',
  sound: 'rgba(255,190,92,.95)',
  song: 'rgba(100,180,255,.9)',
} as const;

interface Drawing {
  readonly context: CanvasRenderingContext2D;
  readonly width: number;
  readonly part: VideoPart;
}

function loudest(contour: Float32Array, from: number, to: number): number {
  const first = clamp(Math.floor(from * PEAK_HZ), 0, contour.length - 1);
  const last = clamp(Math.ceil(to * PEAK_HZ), first + 1, contour.length);
  return contour.subarray(first, last).reduce((top, level) => Math.max(top, level), 0);
}

function drawBeats({ context, width, part: { startsAt, endsAt } }: Drawing) {
  const first = Math.ceil((startsAt - T0) / BEAT - 1e-3);
  for (let beat = first; T0 + beat * BEAT < endsAt; beat++) {
    const isBar = beat % BEATS_PER_BAR === 0;
    const x = ((T0 + beat * BEAT - startsAt) / (endsAt - startsAt)) * width;
    context.fillStyle = isBar ? COLORS.bar : COLORS.beat;
    context.fillRect(Math.round(x), isBar ? 0 : frameHeight, isBar ? 2 : 1, height);
  }
}

interface Loudness {
  readonly contour: Float32Array;
  readonly color: string;
  readonly from: number;
  readonly perPixel: number;
  readonly baseline: number;
  readonly high: number;
}

function drawLoudness({ context, width }: Drawing, { contour, color, from, perPixel, baseline, high }: Loudness) {
  context.fillStyle = color;
  for (let x = 0; x < width; x++) {
    const level = loudest(contour, from + x * perPixel, from + (x + 1) * perPixel) * high;
    context.fillRect(x, baseline - level, 1, level);
  }
}

export function SyncStrip() {
  const { clip, item, part, playFrom } = useVideoPart();
  const { sound } = useVideoSound(item);
  const { contour: song } = useSongPeaks();
  const stripRef = useRef<HTMLDivElement>(null);
  const width = Math.floor(useElementWidth(stripRef, 0));
  const marksRef = useRef<HTMLCanvasElement>(null);
  const framesRef = useRef<HTMLCanvasElement>(null);
  const showFramesRef = useRef<ShowFrames | null>(null);
  const [isOpen, setOpen] = useState(false);
  const { start, speed, startsAt, endsAt } = part;
  const shown = secondsShown(part);

  useEffect(() => {
    let isGone = false;
    void openVideo(`/${item.src}`).then(video => {
      if (isGone || !framesRef.current) return;
      showFramesRef.current = createFramePainter(video, framesRef.current);
      setOpen(true);
    });
    return () => {
      isGone = true;
    };
  }, [item.src]);

  useEffect(() => {
    if (isOpen) showFramesRef.current?.(evenTimes(start, start + shown, frames));
  }, [isOpen, start, shown]);

  useEffect(() => {
    const canvas = marksRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context || !width) return;
    canvas.width = width;
    canvas.height = height;
    const drawing: Drawing = { context, width, part };
    const perPixel = (endsAt - startsAt) / width;
    const room = height - frameHeight;
    drawBeats(drawing);
    if (song)
      drawLoudness(drawing, {
        contour: song,
        color: COLORS.song,
        from: startsAt,
        perPixel,
        baseline: height,
        high: sound ? room / 2 : room,
      });
    if (sound)
      drawLoudness(drawing, {
        contour: sound.contour,
        color: COLORS.sound,
        from: start,
        perPixel: perPixel * speed,
        baseline: frameHeight + room / 2,
        high: room / 2,
      });
  });

  const slide = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || !width) return;
    const perPixel = (endsAt - startsAt) / width;
    captureDrag(
      event,
      dx => playFrom(fitStart(part, start - dx * perPixel * speed)),
      () => {},
    );
  };
  return (
    <div
      ref={stripRef}
      className="sync-strip"
      style={{ height }}
      title="Only the part the clip shows. Blue: the song. Orange: the video’s own sound. Drag sideways to slide the video."
      onPointerDown={slide}
    >
      <canvas ref={framesRef} width={frames * 96} height={frameHeight * 2} style={{ height: frameHeight }} />
      <canvas ref={marksRef} />
      <Playhead key={clip.id} startsAt={startsAt} endsAt={endsAt} />
    </div>
  );
}

function Playhead({ startsAt, endsAt }: Pick<VideoPart, 'startsAt' | 'endsAt'>) {
  const share = usePlay(({ t }) => (t - startsAt) / (endsAt - startsAt));
  if (share < 0 || share > 1) return null;
  return <i className="sync-strip-playhead" style={{ left: `${100 * share}%` }} />;
}
