import {
  isStill,
  type ParamId,
  PARAMS,
  type ParamSpec as SceneParamSpec,
  type WorldId,
  WORLDS,
  worldOf,
} from '../ray-tracer/film/worlds.ts';
import { clipPath, scopeOf } from './param-path.ts';
import type { NumSpec } from './types.ts';

const PREFIX = 'scene';

export interface SceneSetting {
  readonly world: WorldId;
  readonly param: ParamId;
}

const isWorld = (name: string): name is WorldId => Object.hasOwn(WORLDS, name);
const isParam = (name: string): name is ParamId => Object.hasOwn(PARAMS, name);

export const sceneSettingsPrefix = (clipId: string, world: WorldId): string => clipPath(clipId, `${PREFIX}.${world}.`);

export const sceneSettingPath = (clipId: string, { world, param }: SceneSetting): string =>
  `${sceneSettingsPrefix(clipId, world)}${param}`;

export const sceneRowOf = (param: ParamId): string => `${PREFIX}.${param}`;

export function sceneSettingOf(path: string): SceneSetting | null {
  const [prefix, world = '', param = ''] = scopeOf(path).key.split('.');
  return prefix === PREFIX && isWorld(world) && isParam(param) ? { world, param } : null;
}

export function sceneParamOf(path: string): ParamId | null {
  const [prefix, ...rest] = scopeOf(path).key.split('.');
  const param = rest.at(-1) ?? '';
  return prefix === PREFIX && isParam(param) ? param : null;
}

export const standardOf = ({ world, param }: SceneSetting): number => worldOf(world).params[param] ?? 0;

export function sceneSettingSpec(path: string): NumSpec | undefined {
  const param = sceneParamOf(path);
  if (!param) return undefined;
  const { label, note, min, max, step, unit }: SceneParamSpec = PARAMS[param];
  const setting = sceneSettingOf(path);
  return {
    key: path,
    type: 'num',
    label,
    help: note,
    min,
    max,
    step,
    unit: unit === 'degrees' ? '°' : '',
    def: setting ? standardOf(setting) : min,
    anim: setting !== null && !isStill(param),
  };
}
