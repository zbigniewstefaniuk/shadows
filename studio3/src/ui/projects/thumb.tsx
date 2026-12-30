import type { MediaItem } from '../../model/types.ts';

export function Thumb({ item }: { item: MediaItem }) {
  return item.type === 'photo' ? (
    <img src={'/' + item.src} alt="" loading="lazy" />
  ) : (
    <video src={'/' + item.src + '#t=1'} muted preload="metadata" />
  );
}
