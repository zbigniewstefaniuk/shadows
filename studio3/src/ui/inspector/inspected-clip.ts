import { createContext, use } from 'react';
import type { Clip } from '../../model/types.ts';

export const InspectedClip = createContext<Clip | null>(null);

export function useInspectedClip(): Clip {
  const clip = use(InspectedClip);
  if (!clip) throw new Error('This part belongs inside the inspector.');
  return clip;
}
