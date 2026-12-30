import { createContext, use } from 'react';
import type { ClientPoint } from '../layout.ts';

interface ClipsLaneValue {
  barAt: (point: ClientPoint) => number;
  cutBarAt: (point: ClientPoint) => number;
}

export const ClipsLaneContext = createContext<ClipsLaneValue | null>(null);

export function useClipsLane(): ClipsLaneValue {
  const lane = use(ClipsLaneContext);
  if (!lane) throw new Error('This part belongs inside the clips lane.');
  return lane;
}
