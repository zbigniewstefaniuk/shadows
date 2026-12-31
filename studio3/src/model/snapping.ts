import { SAME_BAR } from '../constants.ts';
import { SECTIONS, snapBar } from './song.ts';
import type { Project, SnapMode } from './types.ts';

export type SnapSource = 'playhead' | 'cut' | 'key' | 'emitter' | 'section';
export interface SnapTarget {
  bar: number;
  source: SnapSource;
}
export interface Snapped {
  bar: number;
  target?: SnapTarget;
}

const targetsAt = (source: SnapSource, bars: readonly number[]): SnapTarget[] => bars.map(bar => ({ bar, source }));

export function snapTargets(project: Project, playheadBar: number, movingIds: readonly string[]): SnapTarget[] {
  const staysPut = ({ id }: { id: string }) => !movingIds.includes(id);
  const cuts = project.clips.slice(1).filter(staysPut);
  const layered = project.layers.flatMap(layer => layer.clips).filter(staysPut);
  const keys = Object.values(project.anim).flat().filter(staysPut);
  const emitters = project.emitters.filter(staysPut);
  return [
    ...targetsAt('playhead', [playheadBar]),
    ...targetsAt('cut', [...cuts.map(clip => clip.start), ...layered.flatMap(({ start, end }) => [start, end])]),
    ...targetsAt(
      'key',
      keys.map(key => key.t),
    ),
    ...targetsAt(
      'emitter',
      emitters.flatMap(emitter => (emitter.mode === 'explode' ? [emitter.burstAt] : [emitter.start, emitter.end])),
    ),
    ...targetsAt(
      'section',
      SECTIONS.map(([start]) => start),
    ),
  ];
}

export function snapTo(bar: number, targets: readonly SnapTarget[], mode: SnapMode, reach: number): Snapped {
  if (mode === 'off') return { bar };
  const gridBar = snapBar(bar, mode);
  let target: SnapTarget | undefined;
  let distance = reach;
  for (const candidate of targets) {
    const away = Math.abs(candidate.bar - bar);
    if (away >= distance) continue;
    target = candidate;
    distance = away;
  }
  if (!target || distance > Math.abs(gridBar - bar) + SAME_BAR) return { bar: gridBar };
  return { bar: Math.abs(target.bar - gridBar) < SAME_BAR ? gridBar : target.bar, target };
}
