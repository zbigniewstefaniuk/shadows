import { layerOf } from '../../model/layers.ts';
import { scopeOf } from '../../model/param-path.ts';
import { paramSpec, MOTION_PARAMS, SCENE_GROUPS, LOOK_GROUPS } from '../../model/project.ts';
import { sceneParamOf, sceneRowOf } from '../../model/scene-settings.ts';
import type { Anim, ParamSpec, Project } from '../../model/types.ts';
import { PARAM_IDS } from '../../ray-tracer/film/worlds.ts';

const PLACES = new Map(
  [
    ...[
      ...MOTION_PARAMS,
      ...SCENE_GROUPS.flatMap(group => group.params),
      ...LOOK_GROUPS.flatMap(group => group.params),
    ].map(({ key }) => key),
    ...PARAM_IDS.map(sceneRowOf),
  ].map((row, place) => [row, place]),
);
const rowOf = (path: string) => {
  const { kind, key } = scopeOf(path);
  const param = sceneParamOf(path);
  if (param) return sceneRowOf(param);
  return kind === 'clip' ? key : path;
};
const orderOf = (path: string) => PLACES.get(rowOf(path)) ?? PLACES.size;

export const animatedPaths = (anim: Anim) =>
  Object.keys(anim)
    .filter(path => paramSpec(path))
    .sort((a, b) => orderOf(a) - orderOf(b));

export const keyRows = (anim: Anim) => [...new Set(animatedPaths(anim).map(rowOf))];
export const pathsOfRow = (anim: Anim, row: string) => animatedPaths(anim).filter(path => rowOf(path) === row);

export const formatValue = (v: number, spec: ParamSpec | null | undefined) =>
  (spec && spec.type === 'num' && spec.step >= 1 ? Math.round(v) : (Math.round(v * 100) / 100).toString()) +
  (spec && spec.type === 'num' && spec.unit ? ' ' + spec.unit : '');

type Labelled = Pick<Project, 'clips' | 'layers' | 'emitters'>;

function clipName(project: Labelled, clipId: string) {
  const layer = layerOf(project, clipId);
  const place = (layer?.clips ?? project.clips).findIndex(({ id }) => id === clipId) + 1;
  return layer ? `${layer.name} clip ${place}` : `Clip ${place}`;
}

export function paramLabel(project: Labelled, path: string) {
  const spec = paramSpec(path);
  if (!spec) return path;
  const scope = scopeOf(path);
  if (scope.kind === 'clip') return `${clipName(project, scope.id)} · ${spec.label}`;
  if (scope.kind === 'project') return spec.label;
  const emitter = project.emitters.find(({ id }) => id === scope.id);
  return `${emitter ? emitter.name : 'Emitter'} · ${spec.label}`;
}
