import { create } from 'zustand';
import type { ClipDrop, PictureDrop } from './clip-drop.ts';

export type LaneGesture =
  | { kind: 'idle' }
  | { kind: 'cutting'; bar: number }
  | { kind: 'lifting'; id: string; dx: number; drop: ClipDrop | null }
  | { kind: 'dropping'; drop: PictureDrop };

export const IDLE: LaneGesture = { kind: 'idle' };

export const useLaneGesture = create<LaneGesture>(() => IDLE);
export const setLaneGesture = (gesture: LaneGesture) => useLaneGesture.setState(gesture, true);
