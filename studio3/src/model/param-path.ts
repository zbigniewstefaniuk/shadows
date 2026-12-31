const EMITTER_PREFIX = 'em:';
const CLIP_PREFIX = 'cl:';

export type ParamScope =
  | { kind: 'project'; key: string }
  | { kind: 'emitter'; id: string; key: string }
  | { kind: 'clip'; id: string; key: string };

export const clipPath = (clipId: string, key: string) => `${CLIP_PREFIX}${clipId}.${key}`;

export function scopeOf(path: string): ParamScope {
  const kind = path.startsWith(EMITTER_PREFIX) ? 'emitter' : path.startsWith(CLIP_PREFIX) ? 'clip' : 'project';
  if (kind === 'project') return { kind, key: path };
  const dot = path.indexOf('.');
  return { kind, id: path.slice(EMITTER_PREFIX.length, dot), key: path.slice(dot + 1) };
}
