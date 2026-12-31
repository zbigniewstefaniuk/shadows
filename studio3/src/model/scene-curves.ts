import { CURVE_INFLUENCE, SLOPE_PROBE } from '../constants.ts';
import { cameraSettingAt, isCameraSetting } from '../ray-tracer/film/camera.ts';
import { type Span, valueAt } from '../ray-tracer/film/timeline.ts';
import type { Move, Neighbour, Shot } from '../ray-tracer/film/types.ts';
import type { ParamId } from '../ray-tracer/film/worlds.ts';
import { evalKeys, type KeyShape } from './ease.ts';
import { laneOf } from './layers.ts';
import { scopeOf } from './param-path.ts';
import { uid } from './project.ts';
import { raySceneMove } from './ray-scene.ts';
import { sceneSettingOf, sceneSettingsPrefix } from './scene-settings.ts';
import { BAR, barT, DUR, tBar } from './song.ts';
import type { Anim, Clip, Key, Project, RayScene } from './types.ts';
import { startSeconds } from './video-sync.ts';

export interface PlacedScene {
  readonly clipId: string;
  readonly rayScene: RayScene;
  readonly start: number;
  readonly end: number;
}

function keyedMove(keys: readonly Key[], { start, end }: PlacedScene): Move {
  const bars = (end - start) / BAR;
  const curve = keys.map(({ t, v, interp, o, i, speedIn = 0, speedOut = 0 }) => ({
    t: (barT(t) - start) / (end - start),
    v,
    interp,
    o,
    i,
    speedIn: speedIn * bars,
    speedOut: speedOut * bars,
  }));
  return { from: evalKeys(curve, 0), to: evalKeys(curve, 1), curve };
}

export function sceneMoves(anim: Anim, placed: PlacedScene): Shot['moves'] {
  const { clipId, rayScene } = placed;
  const prefix = sceneSettingsPrefix(clipId, rayScene.world);
  const keyed = Object.keys(anim).flatMap(path => {
    const setting = path.startsWith(prefix) ? sceneSettingOf(path) : null;
    return setting && anim[path].length ? [[setting.param, keyedMove(anim[path], placed)] as const] : [];
  });
  return { ...rayScene.moves, ...Object.fromEntries(keyed) };
}

export const neighbourOf = (anim: Anim, placed: PlacedScene): Neighbour => ({
  shot: { world: placed.rayScene.world, moves: sceneMoves(anim, placed) },
  start: placed.start,
  end: placed.end,
});

const placedOf = ({ id, rayScene, start, end }: Clip): PlacedScene | null =>
  rayScene ? { clipId: id, rayScene, start: startSeconds(start), end: Math.min(barT(end), DUR) } : null;

function spanOf(p: Project, clipId: string): Span | null {
  const lane = laneOf(p, clipId);
  const place = lane.findIndex(({ id }) => id === clipId);
  const [before, here, after] = [place - 1, place, place + 1].map(index => {
    const placed = lane[index] ? placedOf(lane[index]) : null;
    return placed ? neighbourOf(p.anim, placed) : undefined;
  });
  return here ? { ...here, before, after } : null;
}

type CurveKey = Pick<KeyShape, 't' | 'o' | 'i'> & { readonly speed: number };

function curveKeysOf(span: Span, param: ParamId): CurveKey[] {
  const setting = (name: ParamId) => valueAt(span.shot, name, 0);
  const at = (share: number) =>
    isCameraSetting(param) ? cameraSettingAt(span, param, share) : valueAt(span.shot, param, share);
  const isEased = isCameraSetting(param) && setting('ease') === 1 && setting('flow') === 0;
  const waits = param === 'orbit' ? setting('orbitFrom') : 0;
  if (isEased || waits > 0) {
    const shape = { o: setting('leaving'), i: setting('arriving'), speed: 0 };
    return [
      { ...shape, t: waits },
      { ...shape, t: 1 },
    ];
  }
  const shape = { o: CURVE_INFLUENCE, i: CURVE_INFLUENCE };
  return [
    { ...shape, t: 0, speed: (at(SLOPE_PROBE) - at(0)) / SLOPE_PROBE },
    { ...shape, t: 1, speed: (at(1) - at(1 - SLOPE_PROBE)) / SLOPE_PROBE },
  ];
}

export function keysOfMove(p: Project, path: string): Key[] | null {
  const scope = scopeOf(path);
  const setting = sceneSettingOf(path);
  if (!setting || scope.kind !== 'clip') return null;
  const rayScene = laneOf(p, scope.id).find(({ id }) => id === scope.id)?.rayScene;
  const span = spanOf(p, scope.id);
  if (!span || rayScene?.world !== setting.world) return null;
  const { from, to } = raySceneMove(rayScene, setting.param);
  if (from === to) return null;
  const bars = (span.end - span.start) / BAR;
  return curveKeysOf(span, setting.param).map(({ t, o, i, speed }, index) => ({
    id: uid('k'),
    t: tBar(span.start + t * (span.end - span.start)),
    v: index === 0 ? from : to,
    interp: 'ease',
    o,
    i,
    speedIn: speed / bars,
    speedOut: speed / bars,
  }));
}
