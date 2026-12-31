import { laneOf } from './layers.ts';
import { BAR_START, BEATS_PER_BAR } from './song.ts';
import type { Clip, Project, Selection } from './types.ts';

export interface Showcase {
  from: number;
  to: number;
  bestBar: number;
}

function clipShowcase(clip: Clip, previous: Clip | undefined): Showcase {
  const from = Math.max(clip.start, BAR_START);
  const arrivesOverBeats = previous?.subject === clip.subject ? 0 : clip.trans.beats - clip.trans.lead;
  const arrived = from + Math.max(0, arrivesOverBeats) / BEATS_PER_BAR;
  return { from, to: clip.end, bestBar: Math.min(arrived, (from + clip.end) / 2) };
}

export function showcaseOf(project: Project, selection: Selection): Showcase | null {
  if (selection.kind === 'clip') {
    if (!selection.id) return null;
    const lane = laneOf(project, selection.id);
    const index = lane.findIndex(clip => clip.id === selection.id);
    return index < 0 ? null : clipShowcase(lane[index], lane[index - 1]);
  }
  if (selection.kind === 'emitter') {
    const emitter = project.emitters.find(({ id }) => id === selection.id);
    if (!emitter) return null;
    const { mode, start, end, burstAt } = emitter;
    return { from: start, to: end, bestBar: mode === 'explode' ? burstAt + 1 / BEATS_PER_BAR : (start + end) / 2 };
  }
  return null;
}
