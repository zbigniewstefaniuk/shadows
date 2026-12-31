import type { MediaItem } from '../../model/types.ts';
import { stillOf } from '../../server/media.ts';

export function Thumb({ item }: { item: MediaItem }) {
  return <img src={stillOf(item)} alt="" loading="lazy" />;
}
