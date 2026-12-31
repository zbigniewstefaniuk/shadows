import { useState, type PointerEvent, type ReactNode } from 'react';
import { clamp } from '../../model/song.ts';
import type { MediaItem } from '../../model/types.ts';
import { videoDuration } from '../../model/video-trim.ts';
import { stillOf } from '../../server/media.ts';
import { SkimmedVideo } from './skimmed-video.tsx';

interface MediaThumbProps {
  item: MediaItem;
  onSkim?: (second: number) => void;
  children?: ReactNode;
}

export function MediaThumb({ item, onSkim, children }: MediaThumbProps) {
  const [share, setShare] = useState<number | null>(null);
  const isSkimmed = item.type === 'video' && share !== null;
  const skim = (e: PointerEvent<HTMLElement>) => {
    const { left, width } = e.currentTarget.getBoundingClientRect();
    const next = clamp((e.clientX - left) / width, 0, 1);
    setShare(next);
    onSkim?.(next * videoDuration(item));
  };
  const rest = () => setShare(null);
  return (
    <div className="media-thumb" onPointerMove={skim} onPointerLeave={rest} onPointerCancel={rest}>
      <img src={stillOf(item)} alt="" loading="lazy" draggable={false} />
      {isSkimmed && (
        <>
          <SkimmedVideo src={`/${item.src}`} second={share * videoDuration(item)} />
          <i className="skim-line" style={{ left: `${share * 100}%` }} />
        </>
      )}
      {item.duration !== undefined && <span className="tag">{Math.round(item.duration)} s</span>}
      {children}
    </div>
  );
}
