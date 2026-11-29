/* how the timeline orders, names and prints animated parameters */
import { paramSpec, MOTION_PARAMS, SCENE_GROUPS, LOOK_GROUPS } from '../../model/project.ts';
import type { Anim, ParamSpec, Project } from '../../model/types.ts';

/** the Inspector's order of parameters */
const ORDER = [...MOTION_PARAMS, ...SCENE_GROUPS.flatMap(g => g[1]), ...LOOK_GROUPS.flatMap(g => g[1])].map(p => p.key);
const orderOf = (path: string) => (ORDER.includes(path) ? ORDER.indexOf(path) : 1000);

/** the animated parameters the timeline can show, in the Inspector's order */
export const animatedPaths = (anim: Anim) =>
  Object.keys(anim)
    .filter(path => paramSpec(path))
    .sort((a, b) => orderOf(a) - orderOf(b));

/* only number parameters have a step and a unit */
export const formatValue = (v: number, spec: ParamSpec | null | undefined) =>
  (spec && spec.type === 'num' && spec.step >= 1 ? Math.round(v) : (Math.round(v * 100) / 100).toString()) +
  (spec && spec.type === 'num' && spec.unit ? ' ' + spec.unit : '');

/** a parameter's label; emitter parameters are prefixed with the emitter's name */
export const paramLabel = (project: Pick<Project, 'emitters'>, path: string) => {
  const spec = paramSpec(path);
  if (!spec) return path;
  if (path.startsWith('em:')) {
    const emitter = project.emitters.find(e => e.id === path.slice(3).split('.')[0]);
    return `${emitter ? emitter.name : 'Emitter'} · ${spec.label}`;
  }
  return spec.label;
};
