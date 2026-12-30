import { CLIP_BORDER_PX, CLIP_GAP_PX } from '../../../constants.ts';
import { BAR_END, BEATS_PER_BAR } from '../../../model/song.ts';
import type { Clip } from '../../../model/types.ts';

const HIDDEN_PX = CLIP_GAP_PX + 2 * CLIP_BORDER_PX;

export const barsShown = ({ start, end }: Clip) => Math.min(end, BAR_END) - start;

export const beatsWideInside = (clip: Clip, beats: number) =>
  `calc(${beats / BEATS_PER_BAR / barsShown(clip)} * (100% + ${HIDDEN_PX}px))`;
