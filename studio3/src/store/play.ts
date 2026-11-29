/* The playback store's state: playhead time and play/pause. */
import type { StateCreator } from 'zustand';
import { clamp, DUR } from '../model/song.ts';

export interface PlayState {
  t: number;
  playing: boolean;
  setT(t: number): void;
  setPlaying(on: boolean): void;
}

export const playStore: StateCreator<PlayState> = set => ({
  t: 30,
  playing: false,
  setT: t => set({ t: clamp(t, 0, DUR - 0.01) }),
  setPlaying: playing => set({ playing }),
});
