import { useEffect, useRef, useState } from 'react';
import { SAME_FRAME_S } from '../../constants.ts';

interface SkimmedVideoProps {
  src: string;
  second: number;
  onSize?: (size: { width: number; height: number }) => void;
}

export function SkimmedVideo({ src, second, onSize }: SkimmedVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<'loading' | 'shown'>('loading');
  const catchUp = () => {
    const video = videoRef.current;
    if (!video || video.seeking || Math.abs(video.currentTime - second) < SAME_FRAME_S) return;
    video.currentTime = second;
  };
  useEffect(catchUp);
  return (
    <video
      ref={videoRef}
      className={`skimmed ${state}`}
      src={src}
      muted
      preload="auto"
      onLoadedMetadata={e => onSize?.({ width: e.currentTarget.videoWidth, height: e.currentTarget.videoHeight })}
      onSeeked={() => {
        setState('shown');
        catchUp();
      }}
    />
  );
}
