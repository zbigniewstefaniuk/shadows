import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Checkbox } from '@base-ui/react/checkbox';
import { useMedia } from '../../server/media.ts';
import { useStudio, useProject, usePlay, playState, currentProject } from '../../store.ts';
import { runtime, seek, setPlaying } from '../../runtime.ts';
import { videoTime } from '../../engine/bridge.ts';
import { findClip } from '../../model/layers.ts';
import { BAR, barT, tBar } from '../../model/song.ts';
import { fitTrim, playedSpan, videoDuration } from '../../model/video-trim.ts';
import type { Clip, MediaItem, VideoTrim as Trim } from '../../model/types.ts';
import { PLANE_HALF_WIDTH, VIDEO_STRIP_FRAMES, VIDEO_TRIM_STEP } from '../../constants.ts';
import { Section } from '../controls/section.tsx';
import { Check } from '../controls/icons.tsx';
import { NumRow } from './num-row.tsx';

type DragPart = 'start' | 'end' | 'slip';
type Edge = 'start' | 'end';

interface Loupe {
  time: number;
  label: string;
}

const STRIP_CELL_WIDTH = 96;
const STRIP_HEIGHT = 54;
const LOUPE_WIDTH = 176;
const LOUPE_HEIGHT = 99;
const NO_TRIM: Trim = { start: 0, end: 0 };
const BIG_STEP = 1;
const LOUPE_LINGER_MS = 900;

const seconds = (value: number) => `${value.toFixed(1)} s`;
const toStep = (value: number) => Math.round(value / VIDEO_TRIM_STEP) / Math.round(1 / VIDEO_TRIM_STEP);

function seekOnce(video: HTMLVideoElement, time: number): Promise<void> {
  return new Promise(resolve => {
    video.addEventListener('seeked', () => resolve(), { once: true });
    video.currentTime = time;
  });
}

function drawCover(
  context: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  x: number,
  cellWidth: number,
  cellHeight: number,
) {
  const scale = Math.max(cellWidth / video.videoWidth, cellHeight / video.videoHeight);
  const width = video.videoWidth * scale;
  const height = video.videoHeight * scale;
  context.save();
  context.beginPath();
  context.rect(x, 0, cellWidth, cellHeight);
  context.clip();
  context.drawImage(video, x + (cellWidth - width) / 2, (cellHeight - height) / 2, width, height);
  context.restore();
}

function openVideo(src: string): Promise<HTMLVideoElement> {
  const video = document.createElement('video');
  video.muted = true;
  video.preload = 'auto';
  video.src = src;
  return new Promise(resolve => video.addEventListener('loadeddata', () => resolve(video), { once: true }));
}

async function drawFilmstrip(canvas: HTMLCanvasElement, video: HTMLVideoElement, isCancelled: () => boolean) {
  const context = canvas.getContext('2d');
  if (!context) return;
  for (let i = 0; i < VIDEO_STRIP_FRAMES && !isCancelled(); i++) {
    await seekOnce(video, ((i + 0.5) / VIDEO_STRIP_FRAMES) * video.duration);
    drawCover(context, video, i * STRIP_CELL_WIDTH, STRIP_CELL_WIDTH, STRIP_HEIGHT);
  }
}

function createFramePainter(video: HTMLVideoElement, canvas: HTMLCanvasElement) {
  const context = canvas.getContext('2d');
  let busy = false;
  let wanted: number | null = null;
  const paint = async () => {
    if (busy || wanted === null || !context) return;
    busy = true;
    const time = wanted;
    wanted = null;
    await seekOnce(video, time);
    drawCover(context, video, 0, canvas.width, canvas.height);
    busy = false;
    void paint();
  };
  return (time: number) => {
    wanted = time;
    void paint();
  };
}

function NowMarker({ clip, item, duration }: { clip: Clip; item: MediaItem; duration: number }) {
  const t = usePlay(s => Math.round(s.t * 15) / 15);
  const media = useMedia();
  const compiled = runtime.compiled;
  const inClip = t >= barT(clip.start) - BAR && t < barT(clip.end);
  if (!compiled || !inClip) return null;
  const time = videoTime(compiled, media, item.id, t);
  return (
    <div className="vtrim-now" style={{ left: `${(100 * time) / duration}%` }} title={`Now showing ${seconds(time)}`} />
  );
}

export function VideoTrimSection({ clip, item }: { clip: Clip; item: MediaItem }) {
  const setClip = useStudio(s => s.setClip);
  const format = useProject(p => p.format);
  const [sourceAspect, setSourceAspect] = useState(PLANE_HALF_WIDTH);
  const stripCanvasRef = useRef<HTMLCanvasElement>(null);
  const loupeCanvasRef = useRef<HTMLCanvasElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const showFrameRef = useRef<((time: number) => void) | null>(null);
  const [loupe, setLoupe] = useState<Loupe | null>(null);
  const [dragging, setDragging] = useState(false);
  const hideTimerRef = useRef(0);
  const wantedFrameRef = useRef<number | null>(null);
  const duration = videoDuration(item);
  const trim = clip.videoTrim ?? NO_TRIM;
  const span = playedSpan(duration, clip.videoTrim);
  const endTime = span.skip + span.length;
  const percent = (value: number) => `${(100 * value) / duration}%`;
  const canWiden = Math.min(sourceAspect, format.w / format.h) > PLANE_HALF_WIDTH;

  useEffect(() => {
    let cancelled = false;
    void openVideo('/' + item.src).then(async video => {
      const strip = stripCanvasRef.current;
      const loupeCanvas = loupeCanvasRef.current;
      if (cancelled || !strip || !loupeCanvas) return;
      setSourceAspect(video.videoWidth / video.videoHeight);
      await drawFilmstrip(strip, video, () => cancelled);
      if (cancelled) return;
      const showFrame = createFramePainter(video, loupeCanvas);
      showFrameRef.current = showFrame;
      if (wantedFrameRef.current !== null) showFrame(wantedFrameRef.current);
    });
    return () => {
      cancelled = true;
      showFrameRef.current = null;
    };
  }, [item.src]);

  const preview = (time: number, label: string) => {
    const frameTime = Math.min(time, duration - VIDEO_TRIM_STEP);
    setLoupe({ time, label });
    wantedFrameRef.current = frameTime;
    showFrameRef.current?.(frameTime);
  };
  const apply = (next: Trim, patch: Pick<Clip, 'videoLead'> = {}) => {
    const fitted = fitTrim(duration, { start: toStep(next.start), end: toStep(next.end) });
    setClip(
      clip.id,
      { videoTrim: fitted.start > 0 || fitted.end > 0 ? fitted : undefined, ...patch },
      'videoTrim' + clip.id,
    );
    return fitted;
  };
  const trimStart = (start: number, end: number) => {
    const live = liveClip();
    if (live?.videoLead === undefined) return apply({ start, end });
    const fitted = fitTrim(duration, { start: toStep(start), end: toStep(end) });
    return apply(fitted, { videoLead: live.videoLead + (live.videoTrim?.start ?? 0) - fitted.start });
  };
  const showClipInViewer = () => {
    setPlaying(false);
    const bar = tBar(playState().t);
    if (bar < clip.start || bar >= clip.end) seek(barT(Math.max(clip.start, tBar(0))) + 0.01);
  };
  const timeAt = (clientX: number) => {
    const strip = stripRef.current;
    if (!strip) return 0;
    const box = strip.getBoundingClientRect();
    return Math.max(0, Math.min(duration, ((clientX - box.left) / box.width) * duration));
  };
  const liveClip = () => findClip(currentProject(), clip.id);
  const liveTrim = () => liveClip()?.videoTrim ?? NO_TRIM;
  const setEdge = (edge: Edge, time: number) => {
    const current = liveTrim();
    const fitted =
      edge === 'start' ? trimStart(time, current.end) : apply({ start: current.start, end: duration - time });
    preview(edge === 'start' ? fitted.start : duration - fitted.end, edge === 'start' ? 'Start' : 'End');
  };

  const startDrag = (part: DragPart) => (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    const strip = stripRef.current;
    if (!strip) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    showClipInViewer();
    setDragging(true);
    const secondsPerPixel = duration / strip.getBoundingClientRect().width;
    const fromX = event.clientX;
    const from = { ...trim };
    const target = event.currentTarget;
    if (part === 'start') preview(span.skip, 'Start');
    if (part === 'end') preview(endTime, 'End');
    if (part === 'slip') preview(span.skip, 'Starts at');
    const move = (moveEvent: PointerEvent) => {
      const delta = (moveEvent.clientX - fromX) * secondsPerPixel;
      if (part === 'start') setEdge('start', from.start + delta);
      if (part === 'end') setEdge('end', duration - from.end + delta);
      if (part === 'slip') {
        const shift = Math.max(-from.start, Math.min(from.end, delta));
        const fitted = apply({ start: from.start + shift, end: from.end - shift });
        preview(fitted.start, 'Starts at');
      }
    };
    const up = () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      setDragging(false);
      setLoupe(null);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
  };
  const nudge = (edge: Edge) => (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? BIG_STEP : VIDEO_TRIM_STEP;
    const direction = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    if (!direction) return;
    event.preventDefault();
    const live = playedSpan(duration, liveTrim());
    setEdge(edge, (edge === 'start' ? live.skip : live.skip + live.length) + direction * step);
    window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => setLoupe(null), LOUPE_LINGER_MS);
  };
  const hideLoupe = () => {
    window.clearTimeout(hideTimerRef.current);
    setLoupe(null);
  };
  const resetEdge = (edge: Edge) => () =>
    edge === 'start' ? trimStart(0, trim.end) : apply({ start: trim.start, end: 0 });

  return (
    <Section
      title="Video"
      remember="clip-video"
      right={
        <span className="sh-meta" title="How much of the video plays">
          {seconds(span.length)} of {seconds(duration)}
        </span>
      }
    >
      {canWiden && (
        <div className="row">
          <div className="lab static" title="Shows the full width of this video instead of the upright 3:4 crop">
            Whole picture
          </div>
          <div className="ctl">
            <Checkbox.Root
              className="bcheck"
              aria-label="Whole picture"
              checked={clip.wholePicture === true}
              onCheckedChange={checked => setClip(clip.id, { wholePicture: checked || undefined })}
            >
              <Checkbox.Indicator className="bcheck-ind">
                <Check />
              </Checkbox.Indicator>
            </Checkbox.Root>
          </div>
          <span />
        </div>
      )}
      <div className="vtrim-wrap">
        <div
          className={'vtrim' + (dragging ? ' dragging' : '')}
          ref={stripRef}
          onPointerMove={event => {
            if (!dragging) preview(timeAt(event.clientX), '');
          }}
          onPointerLeave={() => {
            if (!dragging) setLoupe(null);
          }}
        >
          <canvas
            ref={stripCanvasRef}
            className="vtrim-strip"
            width={STRIP_CELL_WIDTH * VIDEO_STRIP_FRAMES}
            height={STRIP_HEIGHT}
          />
          <div className="vtrim-cut left" style={{ width: percent(span.skip) }} />
          <div className="vtrim-cut right" style={{ width: percent(duration - endTime) }} />
          <NowMarker clip={clip} item={item} duration={duration} />
          <div
            className="vtrim-keep"
            style={{ left: percent(span.skip), width: percent(span.length) }}
            title="Drag to play a different part of the video"
            onPointerDown={startDrag('slip')}
          >
            <div
              className="vtrim-handle left"
              role="slider"
              tabIndex={0}
              aria-label="Start"
              aria-valuemin={0}
              aria-valuemax={duration}
              aria-valuenow={span.skip}
              aria-valuetext={seconds(span.skip)}
              title="Drag to trim the start · double-click to undo the trim"
              onPointerDown={startDrag('start')}
              onDoubleClick={resetEdge('start')}
              onKeyDown={nudge('start')}
              onBlur={hideLoupe}
            />
            <div
              className="vtrim-handle right"
              role="slider"
              tabIndex={0}
              aria-label="End"
              aria-valuemin={0}
              aria-valuemax={duration}
              aria-valuenow={endTime}
              aria-valuetext={seconds(endTime)}
              title="Drag to trim the end · double-click to undo the trim"
              onPointerDown={startDrag('end')}
              onDoubleClick={resetEdge('end')}
              onKeyDown={nudge('end')}
              onBlur={hideLoupe}
            />
          </div>
        </div>
        <div
          className={'vtrim-loupe' + (loupe ? ' shown' : '')}
          style={{
            left: `clamp(${LOUPE_WIDTH / 2}px, ${percent(loupe?.time ?? 0)}, calc(100% - ${LOUPE_WIDTH / 2}px))`,
          }}
        >
          <canvas ref={loupeCanvasRef} width={LOUPE_WIDTH * 2} height={LOUPE_HEIGHT * 2} />
          <span>
            {loupe?.label ? <b>{loupe.label}</b> : null}
            {seconds(loupe?.time ?? 0)}
          </span>
        </div>
      </div>
      <NumRow
        label="Start"
        unit="s"
        value={span.skip}
        min={0}
        max={duration}
        step={VIDEO_TRIM_STEP}
        onChange={value => setEdge('start', value)}
      />
      <NumRow
        label="End"
        unit="s"
        value={endTime}
        min={0}
        max={duration}
        step={VIDEO_TRIM_STEP}
        onChange={value => setEdge('end', value)}
      />
      <p className="help">Drag the yellow edges to trim. Drag the middle to play a different part.</p>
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
