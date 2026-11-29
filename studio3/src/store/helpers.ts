/* Pure helpers the store actions share: keyframe lookup and creation, emitter parameter paths. */
import { uid } from '../model/project.ts';
import type { Emitter, Key, ParamValue, Project } from '../model/types.ts';
import type { FoundKey } from './types.ts';

export const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o)) as T;

/** the loaded project (actions only run once the editor is up) */
export const loaded = (p: Project | null): Project => {
  if (!p) throw new Error('No project is loaded yet.');
  return p;
};

export const byT = (a: Key, b: Key) => a.t - b.t;
export const newKey = (t: number, v: number, o = 0.33, i = 0.33): Key => ({ id: uid('k'), t, v, interp: 'ease', o, i });

/* emitter parameters are addressed by name ('em:<id>.rate') */
type Fields = Record<string, ParamValue>;
export const fieldsOf = (e: Emitter) => e as unknown as Fields;
export const emitterPath = (path: string) => {
  const [id = '', k = ''] = path.slice(3).split('.');
  return { id, k };
};

/* every keyframe carries a stable id so selections survive re-sorting */
export const ensureKeyIds = (p: Project): Project => {
  for (const path in p.anim) for (const k of p.anim[path]) if (!k.id) k.id = uid('k');
  return p;
};
export const findKey = (p: Project, id: string): FoundKey | null => {
  for (const path in p.anim) {
    const i = p.anim[path].findIndex(k => k.id === id);
    if (i >= 0) return { path, i, k: p.anim[path][i] };
  }
  return null;
};
