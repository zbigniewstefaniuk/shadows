import { paramSpec, MOTION_PARAMS, SCENE_GROUPS, LOOK_GROUPS } from '../../model/project.ts';
import type { Anim, ParamSpec, Project } from '../../model/types.ts';

const ORDER = [
  ...MOTION_PARAMS,
  ...SCENE_GROUPS.flatMap(group => group.params),
  ...LOOK_GROUPS.flatMap(group => group.params),
].map(p => p.key);
const orderOf = (path: string) => (ORDER.includes(path) ? ORDER.indexOf(path) : 1000);

export const animatedPaths = (anim: Anim) =>
  Object.keys(anim)
    .filter(path => paramSpec(path))
    .sort((a, b) => orderOf(a) - orderOf(b));

export const formatValue = (v: number, spec: ParamSpec | null | undefined) =>
  (spec && spec.type === 'num' && spec.step >= 1 ? Math.round(v) : (Math.round(v * 100) / 100).toString()) +
  (spec && spec.type === 'num' && spec.unit ? ' ' + spec.unit : '');

export const paramLabel = (project: Pick<Project, 'emitters'>, path: string) => {
  const spec = paramSpec(path);
  if (!spec) return path;
  if (path.startsWith('em:')) {
    const emitter = project.emitters.find(e => e.id === path.slice(3).split('.')[0]);
    return `${emitter ? emitter.name : 'Emitter'} · ${spec.label}`;
  }
  return spec.label;
};
