import { RAY_SCENE_DRAWN_PERSON } from '../../constants.ts';
import type { MediaItem } from '../../model/types.ts';

export const figureOptions = (media: readonly MediaItem[]): Record<string, string> => ({
  [RAY_SCENE_DRAWN_PERSON]: 'Drawn figure',
  ...Object.fromEntries(
    media.flatMap(({ id, label, figure, figureName }) => (figure ? [[id, figureName ?? label]] : [])),
  ),
});
