import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { useStudio, playState } from '../../store.ts';
import { seek, setPlaying } from '../../runtime.ts';
import { barT, tBar } from '../../model/song.ts';
import { fitTrim, playedSpan, videoDuration } from '../../model/videoTrim.ts';
import type { Clip, MediaItem, VideoTrim as Trim } from '../../model/types.ts';
import { VIDEO_STRIP_FRAMES, VIDEO_TRIM_STEP } from '../../constants.ts';
import { Section } from '../controls/Section.tsx';
import { NumRow } from './NumRow.tsx';

type DragPart = 'start' | 'end' | 'slip';

const STRIP_CELL_WIDTH = 96;
const STRIP_HEIGHT = 54;
const NO_TRIM: Trim = { start: 0, end: 0 };

const seconds = (value: number) => `${value.toFixed(1)} s`;
const toStep = (value: number) => Math.round(value / VIDEO_TRIM_STEP) * VIDEO_TRIM_STEP;

function seekOnce(video: HTMLVideoElement, time: number): Promise<void> {
  return new Promise(resolve => {
    video.addEventListener('seeked', () => resolve(), { once: true });
    video.currentTime = time;
  });
}

async function drawFilmstrip(canvas: HTMLCanvasElement, src: string, isCancelled: () => boolean) {
  const context = canvas.getContext('2d');
  if (!context) return;
  const video = document.createElement('video');
  video.muted = true;
  video.preload = 'auto';
  video.src = src;
  await new Promise<void>(resolve => video.addEventListener('loadeddata', () => resolve(), { once: true }));
  for (let i = 0; i < VIDEO_STRIP_FRAMES && !isCancelled(); i++) {
    await seekOnce(video, ((i + 0.5) / VIDEO_STRIP_FRAMES) * video.duration);
    const scale = Math.max(STRIP_CELL_WIDTH / video.videoWidth, STRIP_HEIGHT / video.videoHeight);
    const width = video.videoWidth * scale;
    const height = video.videoHeight * scale;
    context.save();
    context.beginPath();
    context.rect(i * STRIP_CELL_WIDTH, 0, STRIP_CELL_WIDTH, STRIP_HEIGHT);
    context.clip();
    context.drawImage(
      video,
      i * STRIP_CELL_WIDTH + (STRIP_CELL_WIDTH - width) / 2,
      (STRIP_HEIGHT - height) / 2,
      width,
      height,
    );
    context.restore();
  }
  video.removeAttribute('src');
  video.load();
}

export function VideoTrimSection({ clip, item }: { clip: Clip; item: MediaItem }) {
  const setClip = useStudio(s => s.setClip);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const duration = videoDuration(item);
  const trim = clip.videoTrim ?? NO_TRIM;
  const span = playedSpan(duration, clip.videoTrim);
  const percent = (value: number) => `${(100 * value) / duration}%`;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    void drawFilmstrip(canvas, '/' + item.src, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [item.src]);

  const apply = (next: Trim) => {
    const fitted = fitTrim(duration, { start: toStep(next.start), end: toStep(next.end) });
    setClip(clip.id, { videoTrim: fitted.start > 0 || fitted.end > 0 ? fitted : undefined }, 'videoTrim' + clip.id);
  };
  const showClipStart = () => {
    setPlaying(false);
    const bar = tBar(playState().t);
    if (bar < clip.start || bar >= clip.end) seek(barT(Math.max(clip.start, tBar(0))) + 0.01);
  };
  const startDrag = (part: DragPart) => (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    const strip = stripRef.current;
    if (!strip) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    showClipStart();
    const secondsPerPixel = duration / strip.getBoundingClientRect().width;
    const fromX = event.clientX;
    const from = { ...trim };
    const target = event.currentTarget;
    const move = (moveEvent: PointerEvent) => {
      const delta = (moveEvent.clientX - fromX) * secondsPerPixel;
      if (part === 'start') apply({ start: from.start + delta, end: from.end });
      if (part === 'end') apply({ start: from.start, end: from.end - delta });
      if (part === 'slip') {
        const shift = Math.max(-from.start, Math.min(from.end, delta));
        apply({ start: from.start + shift, end: from.end - shift });
      }
    };
    const up = () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
  };

  return (
    <Section title="Video trim" right={<span className="sh-meta">{seconds(span.length)} used</span>}>
      <div className="vtrim" ref={stripRef}>
        <canvas
          ref={canvasRef}
          className="vtrim-strip"
          width={STRIP_CELL_WIDTH * VIDEO_STRIP_FRAMES}
          height={STRIP_HEIGHT}
        />
        <div className="vtrim-cut left" style={{ width: percent(span.skip) }} />
        <div className="vtrim-cut right" style={{ width: percent(duration - span.skip - span.length) }} />
        <div
          className="vtrim-keep"
          style={{ left: percent(span.skip), width: percent(span.length) }}
          title="Drag to choose which part of the video plays · drag the edges to trim"
          onPointerDown={startDrag('slip')}
        >
          <div className="vtrim-handle left" title="Drag to trim the start" onPointerDown={startDrag('start')} />
          <div className="vtrim-handle right" title="Drag to trim the end" onPointerDown={startDrag('end')} />
        </div>
      </div>
      <div className="vtrim-scale">
        <span>0 s</span>
        <span>
          plays {seconds(span.skip)} – {seconds(span.skip + span.length)}
        </span>
        <span>{seconds(duration)}</span>
      </div>
      <NumRow
        label="Skip start"
        unit="s"
        value={trim.start}
        min={0}
        max={duration}
        step={VIDEO_TRIM_STEP}
        onChange={value => apply({ start: value, end: trim.end })}
      />
      <NumRow
        label="Cut end"
        unit="s"
        value={trim.end}
        min={0}
        max={duration}
        step={VIDEO_TRIM_STEP}
        onChange={value => apply({ start: trim.start, end: value })}
      />
      <p className="help">
        The video starts one bar before the cut, so it is already moving during the transition. If the clip is longer
        than the part you keep, that part loops.
      </p>
      {clip.videoTrim && (
        <div className="btnrow">
          <button className="pill" onClick={() => setClip(clip.id, { videoTrim: undefined }, null)}>
            Use the whole video
          </button>
        </div>
      )}
    </Section>
  );
}
