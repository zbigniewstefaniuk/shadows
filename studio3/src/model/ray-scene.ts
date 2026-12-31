import { DEFAULT_ELEMENT_TEXT, RAY_SCENE_DEEP_SHADE, RAY_SCENE_VIDEO } from '../constants.ts';
import type { ClipSlot, Move } from '../ray-tracer/film/types.ts';
import { type ParamId, paramsOf, type WorldId, worldOf } from '../ray-tracer/film/worlds.ts';
import { showsNoForm } from './elements.ts';
import { hexToRgb } from './life-curves.ts';
import { BAR, BAR_START, clamp, lerp } from './song.ts';
import type { Clip, MediaItem, RayScene, ScenePicture } from './types.ts';

export const newScenePicture = (media: string): ScenePicture => ({ media, start: 0, speed: RAY_SCENE_VIDEO.normal });

export const newRayScene = (world: WorldId, former?: RayScene): RayScene => ({
  world,
  moves: {},
  pictures: former?.pictures ?? {},
  words: former?.words ?? DEFAULT_ELEMENT_TEXT,
});

export function pickWorld({ rayScene, formerScenes }: Clip, world: WorldId | null) {
  const left = rayScene ? { ...formerScenes, [rayScene.world]: rayScene } : { ...formerScenes };
  if (!world) return { rayScene: undefined, formerScenes: left };
  const { [world]: known, ...others } = left;
  return { rayScene: known ?? newRayScene(world, rayScene), formerScenes: others };
}

const standardOf = (world: WorldId, param: ParamId): number => worldOf(world).params[param] ?? 0;

export function raySceneMove({ world, moves }: RayScene, param: ParamId): Move {
  const standard = standardOf(world, param);
  return moves[param] ?? { from: standard, to: standard };
}

export function withMove(scene: RayScene, param: ParamId, move: Move): RayScene {
  return { ...scene, moves: { ...scene.moves, [param]: move } };
}

export function withStandard(scene: RayScene, param: ParamId): RayScene {
  const { [param]: _dropped, ...moves } = scene.moves;
  return { ...scene, moves };
}

export function changedParams(scene: RayScene): ParamId[] {
  return paramsOf(scene.world).filter(param => {
    const { from, to } = raySceneMove(scene, param);
    const standard = standardOf(scene.world, param);
    return from !== standard || to !== standard;
  });
}

export const showsOnlyScene = ({ rayScene, subject }: Clip): boolean => rayScene !== undefined && showsNoForm(subject);

export function pictureSlotsOf(world: WorldId): readonly ClipSlot[] {
  const { extras } = worldOf(world);
  return [
    ...(extras.includes('clip') ? (['clip'] as const) : []),
    ...(extras.includes('sides') ? (['left', 'right'] as const) : []),
  ];
}

export function raySceneLabel({ world, pictures }: RayScene, media: readonly MediaItem[]): string {
  const shown = media.find(({ id }) => id === pictures.clip?.media);
  return worldOf(world).extras.includes('clip') && shown ? shown.label : worldOf(world).label;
}

type ClipSpan = Pick<Clip, 'start' | 'end'>;

function scenePart(scene: RayScene, piece: ClipSpan, { start, end }: ClipSpan): RayScene {
  const shareAt = (bar: number) => clamp((bar - start) / (end - start), 0, 1);
  const valueAt = ({ from, to }: Move, bar: number) => lerp(from, to, shareAt(bar));
  const moves = Object.fromEntries(
    Object.entries(scene.moves).map(([param, move]) => [
      param,
      { from: valueAt(move, piece.start), to: valueAt(move, piece.end) },
    ]),
  );
  const passed = (Math.max(piece.start, BAR_START) - Math.max(start, BAR_START)) * BAR;
  const pictures = Object.fromEntries(
    Object.entries(scene.pictures).map(([slot, picture]) => [
      slot,
      { ...picture, start: picture.start + passed * picture.speed },
    ]),
  );
  return { ...scene, moves, pictures };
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
