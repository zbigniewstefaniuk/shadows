import { create } from 'zustand';
import type { ClipDrop, Landing, PictureDrop } from './clip-drop.ts';

export type LaneGesture =
  | { kind: 'idle' }
  | { kind: 'cutting'; lane: string; bar: number }
  | { kind: 'lifting'; id: string; dx: number; drop: ClipDrop | null }
  | { kind: 'landing'; id: string; landing: Landing }
  | { kind: 'dropping'; lane: string; drop: PictureDrop };

export const IDLE: LaneGesture = { kind: 'idle' };

export const useLaneGesture = create<LaneGesture>(() => IDLE);
export const setLaneGesture = (gesture: LaneGesture) => useLaneGesture.setState(gesture, true);
