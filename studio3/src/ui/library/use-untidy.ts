import { useQuery } from '@tanstack/react-query';
import { findUntidy } from '../../model/media-faults.ts';
import { faultsQuery, useMedia } from '../../server/media.ts';

export function useUntidy() {
  const media = useMedia();
  const { data: faults = [], isPending } = useQuery(faultsQuery);
  return { ...findUntidy(media, faults), isPending };
}

export function useUntidyCount(): number {
  const { unreadable, twins, frames, names, isPending } = useUntidy();
  return isPending ? 0 : unreadable.length + twins.length + frames.length + names.length;
}
