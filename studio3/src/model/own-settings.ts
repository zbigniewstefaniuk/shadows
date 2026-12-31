import { SAME_BAR } from '../constants.ts';
import { splitSegment } from './ease.ts';
import { clipPath, scopeOf } from './param-path.ts';
import { clipParamSpec, MOTION_PARAMS, uid } from './project.ts';
import { hasSceneParam } from './ray-scene.ts';
import { sceneParamOf, sceneRowOf, sceneSettingOf, sceneSettingPath } from './scene-settings.ts';
import type { Span } from './arrange.ts';
import type { Anim, Clip, Key, Project } from './types.ts';

type OwnedBy = Pick<Clip, 'id' | 'ownValues'>;
type Animated = Pick<Project, 'anim'>;

const MOTION_KEYS: ReadonlySet<string> = new Set(MOTION_PARAMS.map(({ key }) => key));

export const ownPaths = (anim: Anim, clipId: string) =>
  Object.keys(anim).filter(path => path.startsWith(clipPath(clipId, '')));

export const ownKeysOf = (anim: Anim, { id, ownValues }: OwnedBy): string[] =>
  [...new Set([...Object.keys(ownValues ?? {}), ...ownPaths(anim, id).map(path => scopeOf(path).key)])].filter(
    key => !sceneSettingOf(key),
  );

export const isAnimated = (anim: Anim, path: string) => (anim[path]?.length ?? 0) > 0;

export const hasOwn = (anim: Anim, { id, ownValues }: OwnedBy, key: string) =>
  ownValues?.[key] !== undefined || isAnimated(anim, clipPath(id, key));

export const motionPath = ({ anim }: Animated, clip: OwnedBy, key: string) =>
  !hasOwn(anim, clip, key) && isAnimated(anim, key) ? key : clipPath(clip.id, key);

export function pathOnClip(project: Animated, clip: OwnedBy & Pick<Clip, 'rayScene'>, path: string) {
  const { kind, key } = scopeOf(path);
  const param = sceneParamOf(path);
  if (param) {
    const { rayScene } = clip;
    return rayScene && hasSceneParam(rayScene.world, param)
      ? sceneSettingPath(clip.id, { world: rayScene.world, param })
      : sceneRowOf(param);
  }
  return kind === 'clip' || MOTION_KEYS.has(path) ? motionPath(project, clip, key) : path;
}

export const isMotion = (key: string) => MOTION_KEYS.has(key);

export const canFollowProject = (key: string) => !isMotion(key) && !sceneSettingOf(key);

export function keysWithin(keys: readonly Key[], { start, end }: Span): Key[] {
  const cut = keys.map(key => ({ ...key }));
  for (const bar of [start, end]) {
    const next = cut.findIndex(key => key.t > bar + SAME_BAR);
    if (next < 1 || Math.abs(cut[next - 1].t - bar) < SAME_BAR) continue;
    const { from, middle, to } = splitSegment(cut[next - 1], cut[next], bar);
    cut.splice(next - 1, 2, from, { ...middle, id: uid('k') }, to);
  }
  return cut.filter(({ t }) => t > start - SAME_BAR && t < end + SAME_BAR).map(key => ({ ...key, id: uid('k') }));
}

export function forgetOwnKeys({ anim }: Animated, clipId: string) {
  for (const path of ownPaths(anim, clipId)) delete anim[path];
}

export function copyOwnKeys({ anim }: Animated, fromId: string, toId: string) {
  for (const path of ownPaths(anim, fromId))
    anim[clipPath(toId, scopeOf(path).key)] = anim[path].map(key => ({ ...key, id: uid('k') }));
}

export function shiftOwnKeys({ anim }: Animated, clipId: string, bars: number) {
  if (Math.abs(bars) < SAME_BAR) return;
  for (const path of ownPaths(anim, clipId)) for (const key of anim[path]) key.t += bars;
}

export const canBeOwn = (path: string) => clipParamSpec(path) !== undefined;
