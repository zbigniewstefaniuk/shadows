import type { StateCreator } from 'zustand';
import { FIRST_OPENED_AT_S, PLAYING_READOUT_HZ } from '../constants.ts';
import { clamp, DUR } from '../model/song.ts';

export interface PlayState {
  t: number;
  playing: boolean;
  setT(t: number): void;
  setPlaying(on: boolean): void;
}

export const readoutTime = ({ t, playing }: PlayState) =>
  playing ? Math.floor(t * PLAYING_READOUT_HZ) / PLAYING_READOUT_HZ : t;

export const playStore: StateCreator<PlayState> = set => ({
  t: FIRST_OPENED_AT_S,
  playing: false,
  setT: t => set({ t: clamp(t, 0, DUR - 0.01) }),
  setPlaying: playing => set({ playing }),
});
