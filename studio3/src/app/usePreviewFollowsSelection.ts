import { useEffect } from 'react';
import { INSIDE_CLIP_S } from '../constants.ts';
import { showcaseOf } from '../model/showcase.ts';
import { barT, tBar } from '../model/song.ts';
import { seek } from '../runtime.ts';
import { playState, useStudio } from '../store.ts';

export function usePreviewFollowsSelection() {
  useEffect(
    () =>
      useStudio.subscribe(({ project, selection }, before) => {
        if (selection === before.selection || !project || !before.project || playState().playing) return;
        const showcase = showcaseOf(project, selection);
        const bar = tBar(playState().t);
        if (!showcase || (bar >= showcase.from && bar < showcase.to)) return;
        seek(barT(showcase.bestBar) + INSIDE_CLIP_S);
      }),
    [],
  );
}
