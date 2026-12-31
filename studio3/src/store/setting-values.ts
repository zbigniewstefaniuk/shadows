import { evalKeys } from '../model/ease.ts';
import { findClip } from '../model/layers.ts';
import { scopeOf } from '../model/param-path.ts';
import { holdSceneValue, sceneValueAt } from '../model/ray-scene.ts';
import { sceneSettingOf } from '../model/scene-settings.ts';
import type { ParamValue, Project } from '../model/types.ts';
import { fieldsOf, keepBurstInside } from './helpers.ts';

export function settingAt(p: Project, path: string, bar: number): ParamValue {
  const keys = p.anim[path];
  if (keys?.length) return evalKeys(keys, bar);
  const scope = scopeOf(path);
  if (scope.kind === 'project') return p.scene[path];
  if (scope.kind === 'clip') {
    const clip = findClip(p, scope.id);
    const setting = sceneSettingOf(path);
    if (clip && setting) return sceneValueAt(clip, setting, bar);
    return clip?.ownValues?.[scope.key] ?? settingAt(p, scope.key, bar);
  }
  const emitter = p.emitters.find(({ id }) => id === scope.id);
  return emitter ? fieldsOf(emitter)[scope.key] : 0;
}

export function storeSetting(p: Project, path: string, value: ParamValue) {
  const scope = scopeOf(path);
  if (scope.kind === 'project') p.scene[path] = value;
  if (scope.kind === 'clip') {
    const clip = findClip(p, scope.id);
    const setting = sceneSettingOf(path);
    if (clip && setting) holdSceneValue(clip, setting, Number(value));
    else if (clip) clip.ownValues = { ...clip.ownValues, [scope.key]: Number(value) };
  }
  if (scope.kind === 'emitter') {
    const emitter = p.emitters.find(({ id }) => id === scope.id);
    if (!emitter) return;
    fieldsOf(emitter)[scope.key] = value;
    keepBurstInside(emitter);
  }
}

export function scopeStart(p: Project, path: string): number | null {
  const scope = scopeOf(path);
  if (scope.kind === 'clip') return findClip(p, scope.id)?.start ?? null;
  if (scope.kind === 'emitter') return p.emitters.find(({ id }) => id === scope.id)?.start ?? null;
  return null;
}
