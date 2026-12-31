import { INSIDE_CLIP_S } from '../constants.ts';
import { findClip } from '../model/layers.ts';
import { scopeOf } from '../model/param-path.ts';
import { BAR, BAR_END, BAR_START, barT, clamp } from '../model/song.ts';
import type { Project } from '../model/types.ts';

const AT_THE_EDGE_S = 2 * INSIDE_CLIP_S;

function clipEdges(p: Project, path: string) {
  const scope = scopeOf(path);
  const clip = scope.kind === 'clip' ? findClip(p, scope.id) : undefined;
  return clip && { start: Math.max(clip.start, BAR_START), end: Math.min(clip.end, BAR_END) };
}

export function barInScope(p: Project, path: string, bar: number): number {
  const edges = clipEdges(p, path);
  if (!edges) return bar;
  const nearEdge = [edges.start, edges.end].find(edge => Math.abs(edge - bar) * BAR <= AT_THE_EDGE_S);
  return nearEdge ?? clamp(bar, edges.start, edges.end);
}

export function keySecond(p: Project, path: string, bar: number): number {
  const edges = clipEdges(p, path);
  if (!edges) return barT(bar);
  return clamp(barT(bar), barT(edges.start) + INSIDE_CLIP_S, barT(edges.end) - INSIDE_CLIP_S);
}
