import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { VIDEO_PART, VIDEO_STRIP_FRAMES } from '../../../constants.ts';
import { clamp } from '../../../model/song.ts';
import { secondsShown } from '../../../model/video-part.ts';
import { captureDrag } from '../../timeline/pointer.ts';
import { createFramePainter, evenTimes, openVideo, type ShowFrames } from '../video-frames.ts';
import { useVideoPart } from './video-part-context.ts';

const STRIP = { width: 768, height: 108 } as const;
const LOUPE = { width: 352, height: 198 } as const;

export function PartPicker() {
  const { item, part, playFrom } = useVideoPart();
  const { duration, start } = part;
  const wrapRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLCanvasElement>(null);
  const loupeRef = useRef<HTMLCanvasElement>(null);
  const showLoupeRef = useRef<ShowFrames | null>(null);
  const [looksAt, setLooksAt] = useState<number | null>(null);
  const length = Math.min(duration, secondsShown(part));
  const percent = (second: number) => `${(100 * second) / duration}%`;

  useEffect(() => {
    let isGone = false;
    const { src } = item;
    void Promise.all([openVideo(`/${src}`), openVideo(`/${src}`)]).then(([stripVideo, loupeVideo]) => {
      if (isGone || !stripRef.current || !loupeRef.current) return;
      createFramePainter(stripVideo, stripRef.current)(evenTimes(0, duration, VIDEO_STRIP_FRAMES));
      showLoupeRef.current = createFramePainter(loupeVideo, loupeRef.current);
    });
    return () => {
      isGone = true;
      showLoupeRef.current = null;
    };
  }, [item, duration]);

  const lookAt = (second: number) => {
    setLooksAt(second);
    showLoupeRef.current?.([second]);
  };
  const secondAt = (clientX: number) => {
    const { left, width } = wrapRef.current?.getBoundingClientRect() ?? { left: 0, width: 1 };
    return clamp((clientX - left) / width, 0, 1) * duration;
  };
  const grab = (event: PointerEvent<HTMLElement>, from: number) => {
    if (event.button !== 0) return;
    const { width } = wrapRef.current?.getBoundingClientRect() ?? { width: 1 };
    const moveTo = (wanted: number) => {
      const next = clamp(wanted, 0, duration - length);
      playFrom(next);
      lookAt(next);
    };
    moveTo(from);
    captureDrag(
      event,
      dx => moveTo(from + (dx / width) * duration),
      () => setLooksAt(null),
    );
  };
  return (
    <div className="vtrim-wrap">
      <div
        ref={wrapRef}
        className="vtrim"
        title="The whole video. Drag the yellow window, or click where the clip should start."
        onPointerDown={event => grab(event, secondAt(event.clientX))}
        onPointerMove={event => {
          if (!event.buttons) lookAt(secondAt(event.clientX));
        }}
        onPointerLeave={event => {
          if (!event.buttons) setLooksAt(null);
        }}
      >
        <canvas ref={stripRef} className="vtrim-strip" {...STRIP} />
        <div className="vtrim-cut left" style={{ width: percent(start) }} />
        <div className="vtrim-cut right" style={{ width: percent(Math.max(0, duration - start - length)) }} />
        <div
          className="vtrim-keep"
          style={{ left: percent(start), width: percent(length), minWidth: VIDEO_PART.leastWindowPx }}
          onPointerDown={event => grab(event, start)}
        />
      </div>
      <div
        className={'vtrim-loupe' + (looksAt === null ? '' : ' shown')}
        style={{
          left: `clamp(${LOUPE.width / 4}px, ${percent(looksAt ?? 0)}, calc(100% - ${LOUPE.width / 4}px))`,
        }}
      >
        <canvas ref={loupeRef} {...LOUPE} />
        <span>{(looksAt ?? 0).toFixed(1)} s</span>
      </div>
    </div>
  );
}
