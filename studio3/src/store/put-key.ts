import { SAME_BAR } from '../constants.ts';
import { putOnCurve } from '../model/curve-keys.ts';
import { keysOfMove } from '../model/scene-curves.ts';
import { sceneSettingOf } from '../model/scene-settings.ts';
import { BAR_START } from '../model/song.ts';
import type { Key, Project } from '../model/types.ts';
import { byT, newKey } from './helpers.ts';
import { scopeStart, settingAt, storeSetting } from './setting-values.ts';

export const keyAt = (keys: readonly Key[], bar: number) => keys.find(key => Math.abs(key.t - bar) < SAME_BAR);

export function putKey(p: Project, path: string, bar: number, value: number) {
  const keys = p.anim[path] ?? (p.anim[path] = []);
  const here = keyAt(keys, bar);
  if (here) here.v = value;
  else if (sceneSettingOf(path)) p.anim[path] = putOnCurve(keys, bar, value);
  else {
    keys.push(newKey(bar, value));
    keys.sort(byT);
  }
}

export function animateMove(p: Project, path: string): boolean {
  const moving = keysOfMove(p, path);
  if (moving) p.anim[path] = moving;
  return moving !== null;
}

export function startAnimating(p: Project, path: string, bar: number) {
  if (animateMove(p, path)) return;
  const start = Math.max(scopeStart(p, path) ?? bar, BAR_START);
  const from = Number(settingAt(p, path, start));
  storeSetting(p, path, from);
  if (start < bar - SAME_BAR) putKey(p, path, start, from);
}
