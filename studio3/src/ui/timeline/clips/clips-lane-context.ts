import { createContext, use } from 'react';
import type { ClientPoint } from '../layout.ts';
import type { ClipDrop, PictureDrop } from './clip-drop.ts';

export type LaneGesture =
  | { kind: 'idle' }
  | { kind: 'cutting'; bar: number }
  | { kind: 'lifting'; id: string; dx: number; drop: ClipDrop | null }
  | { kind: 'dropping'; drop: PictureDrop };

export const IDLE: LaneGesture = { kind: 'idle' };

interface ClipsLaneValue {
  gesture: LaneGesture;
  setGesture: (gesture: LaneGesture) => void;
  barAt: (point: ClientPoint) => number;
  cutBarAt: (point: ClientPoint) => number;
}

export const ClipsLaneContext = createContext<ClipsLaneValue | null>(null);

export function useClipsLane(): ClipsLaneValue {
  const lane = use(ClipsLaneContext);
  if (!lane) throw new Error('This part belongs inside the clips lane.');
  return lane;
}
