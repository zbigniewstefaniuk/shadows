import { uid } from '../model/project.ts';
import { clamp } from '../model/song.ts';
import type { Emitter, Key, ParamValue, Project } from '../model/types.ts';
import type { FoundKey } from './types.ts';

export const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o)) as T;

export const loaded = (p: Project | null): Project => {
  if (!p) throw new Error('No project is loaded yet.');
  return p;
};

export const byT = (a: Key, b: Key) => a.t - b.t;
export const newKey = (t: number, v: number, o = 0.33, i = 0.33): Key => ({ id: uid('k'), t, v, interp: 'ease', o, i });

type Fields = Record<string, ParamValue>;
export const fieldsOf = (e: Emitter) => e as unknown as Fields;
export const emitterPath = (path: string) => {
  const [id = '', k = ''] = path.slice(3).split('.');
  return { id, k };
};

export const emitterKeyPaths = (p: Project, id: string) =>
  Object.keys(p.anim).filter(path => path.startsWith(`em:${id}.`));
export const keepBurstInside = (e: Emitter) => {
  if (e.mode === 'explode') e.burstAt = clamp(e.burstAt, e.start, e.end);
};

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
