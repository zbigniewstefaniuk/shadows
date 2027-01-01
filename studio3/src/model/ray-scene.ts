import { DEFAULT_ELEMENT_TEXT, RAY_SCENE_DEEP_SHADE, RAY_SCENE_VIDEO } from '../constants.ts';
import type { ClipSlot, Move } from '../ray-tracer/film/types.ts';
import { type ParamId, paramsOf, type WorldId, worldOf } from '../ray-tracer/film/worlds.ts';
import { showsNoForm } from './elements.ts';
import { hexToRgb } from './life-curves.ts';
import { type SceneSetting, sceneSettingPath, standardOf } from './scene-settings.ts';
import { BAR_START, clamp, lerp } from './song.ts';
import type { Anim, Clip, MediaItem, RayScene, ScenePicture } from './types.ts';
import { startSeconds } from './video-sync.ts';

type SceneClip = Pick<Clip, 'start' | 'end' | 'rayScene' | 'formerScenes'>;

export const newScenePicture = (media: string): ScenePicture => ({ media, start: 0, speed: RAY_SCENE_VIDEO.normal });

export const newRayScene = (world: WorldId, former?: RayScene): RayScene => ({
  world,
  moves: {},
  pictures: former?.pictures ?? {},
  words: former?.words ?? DEFAULT_ELEMENT_TEXT,
  ...(former?.person ? { person: former.person } : {}),
});

export function pickWorld({ rayScene, formerScenes }: Clip, world: WorldId | null) {
  const left = rayScene ? { ...formerScenes, [rayScene.world]: rayScene } : { ...formerScenes };
  if (!world) return { rayScene: undefined, formerScenes: left };
  const { [world]: known, ...others } = left;
  return { rayScene: known ?? newRayScene(world, rayScene), formerScenes: others };
}

export function raySceneMove({ world, moves }: RayScene, param: ParamId): Move {
  const standard = standardOf({ world, param });
  return moves[param] ?? { from: standard, to: standard };
}

export const hasSceneParam = (world: WorldId, param: ParamId): boolean => param in worldOf(world).params;

export function sceneValueAt(clip: SceneClip, setting: SceneSetting, bar: number): number {
  const { end } = clip;
  const scene = sceneOf(clip, setting.world);
  if (!scene) return standardOf(setting);
  const start = Math.max(clip.start, BAR_START);
  const { from, to } = raySceneMove(scene, setting.param);
  return lerp(from, to, clamp((bar - start) / (end - start), 0, 1));
}

function sceneOf({ rayScene, formerScenes }: SceneClip, world: WorldId): RayScene | undefined {
  return rayScene?.world === world ? rayScene : formerScenes?.[world];
}

export function holdSceneValue(clip: SceneClip, { world, param }: SceneSetting, value: number) {
  const scene = sceneOf(clip, world);
  if (scene) scene.moves[param] = { from: value, to: value };
}

export function forgetSceneMoves(clip: SceneClip, world: WorldId, params: readonly ParamId[]) {
  const scene = sceneOf(clip, world);
  for (const param of params) delete scene?.moves[param];
}

export function withMove(scene: RayScene, param: ParamId, move: Move): RayScene {
  return { ...scene, moves: { ...scene.moves, [param]: move } };
}

export function changedParams(clipId: string, scene: RayScene, anim: Anim): ParamId[] {
  const { world } = scene;
  return paramsOf(world).filter(param => {
    const { from, to } = raySceneMove(scene, param);
    const standard = standardOf({ world, param });
    return from !== standard || to !== standard || sceneSettingPath(clipId, { world, param }) in anim;
  });
}

export const showsOnlyScene = ({ rayScene, subject }: Clip): boolean => rayScene !== undefined && showsNoForm(subject);

export const showsPerson = (world: WorldId): boolean => 'personX' in worldOf(world).params;

export function pictureSlotsOf(world: WorldId): readonly ClipSlot[] {
  const { extras } = worldOf(world);
  return [
    ...(extras.includes('clip') ? (['clip'] as const) : []),
    ...(extras.includes('sides') ? (['left', 'right'] as const) : []),
  ];
}

export function shownMediaOf({ world, pictures }: RayScene): string | undefined {
  const slot = pictureSlotsOf(world).at(0);
  return slot && pictures[slot]?.media;
}

export function raySceneLabel({ world, pictures }: RayScene, media: readonly MediaItem[]): string {
  const shown = media.find(({ id }) => id === pictures.clip?.media);
  return worldOf(world).extras.includes('clip') && shown ? shown.label : worldOf(world).label;
}

type ClipSpan = Pick<Clip, 'start' | 'end'>;

function picturesFrom({ pictures }: RayScene, seconds: number): RayScene['pictures'] {
  return Object.fromEntries(
    Object.entries(pictures).map(([slot, picture]) => [
      slot,
      { ...picture, start: Math.max(0, picture.start + seconds * picture.speed) },
    ]),
  );
}

export function trimmedScene(clip: Clip, start: number): Pick<Clip, 'rayScene'> {
  const { rayScene } = clip;
  const seconds = startSeconds(start) - startSeconds(clip.start);
  return rayScene ? { rayScene: { ...rayScene, pictures: picturesFrom(rayScene, seconds) } } : {};
}

function scenePart(scene: RayScene, piece: ClipSpan, { start, end }: ClipSpan): RayScene {
  const shareAt = (bar: number) => clamp((bar - start) / (end - start), 0, 1);
  const valueAt = ({ from, to }: Move, bar: number) => lerp(from, to, shareAt(bar));
  const moves = Object.fromEntries(
    Object.entries(scene.moves).map(([param, move]) => [
      param,
      { from: valueAt(move, piece.start), to: valueAt(move, piece.end) },
    ]),
  );
  return { ...scene, moves, pictures: picturesFrom(scene, startSeconds(piece.start) - startSeconds(start)) };
}

export function rayScenePart<Piece extends Clip>(piece: Piece, whole: ClipSpan): Piece {
  const { rayScene, formerScenes } = piece;
  if (!rayScene && !formerScenes) return piece;
  const former = Object.values(formerScenes ?? {}).map(scene => [scene.world, scenePart(scene, piece, whole)] as const);
  return {
    ...piece,
    ...(rayScene ? { rayScene: scenePart(rayScene, piece, whole) } : {}),
    ...(formerScenes ? { formerScenes: Object.fromEntries(former) } : {}),
  };
}

export function deepShadeOf(hex: string): string {
  const channels = hexToRgb(hex).map(share => Math.round(share * RAY_SCENE_DEEP_SHADE * 255));
  return `#${channels.map(channel => channel.toString(16).padStart(2, '0')).join('')}`;
}
