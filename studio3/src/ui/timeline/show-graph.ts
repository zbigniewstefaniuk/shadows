import { flushSync } from 'react-dom';
import { CLIP_GRAPH_SHARE, MAX_PX_PER_BAR, TIMELINE_LEFT } from '../../constants.ts';
import { lengthOf } from '../../model/arrange.ts';
import { findClip } from '../../model/layers.ts';
import { scopeOf } from '../../model/param-path.ts';
import type { Clip } from '../../model/types.ts';
import { currentProject, studio } from '../../store.ts';
import { timeAxis } from './layout.ts';

function zoomTo(body: Element, clip: Clip) {
  const room = body.clientWidth - TIMELINE_LEFT;
  const pxPerBar = Math.min(MAX_PX_PER_BAR, (room * CLIP_GRAPH_SHARE) / lengthOf(clip));
  studio().setView({ pxPerBar });
  requestAnimationFrame(() => {
    const margin = (room - lengthOf(clip) * pxPerBar) / 2;
    body.scrollLeft = timeAxis(pxPerBar).toX(clip.start) - TIMELINE_LEFT - margin;
    body.querySelector('.lane.graph')?.scrollIntoView({ block: 'nearest' });
  });
}

export function showGraph(path: string) {
  studio().setFocusParam(path);
  flushSync(() => studio().setView({ graphLane: 'open', filmView: 'timeline' }));
  const scope = scopeOf(path);
  const clip = scope.kind === 'clip' ? findClip(currentProject(), scope.id) : undefined;
  const body = document.querySelector('.tl-body');
  if (clip && body) zoomTo(body, clip);
}
