import { RAY_SCENE_DEPTH_VIDEO, RAY_SCENE_ECHO_DELAY, RAY_SCENE_GRADE } from './constants.ts';
import type { Compiled, CompiledClip } from './model/derive.ts';
import { pictureSlotsOf, raySceneMove } from './model/ray-scene.ts';
import { DUR } from './model/song.ts';
import type { Format, MediaItem, RayScene, Scene } from './model/types.ts';
import type { ClipCut, ClipSlot, Film, Grade, Move, Neighbour, Palette, Shot } from './ray-tracer/film/types.ts';
import { worldOf } from './ray-tracer/film/worlds.ts';

const FILE_ENDING = /\.[^./]+$/;
const DIGITS = '0123456789';

const paletteOf = ({ sceneCold, sceneColdDeep, sceneHot, sceneHotDeep }: Scene): Palette => ({
  cold: sceneCold,
  coldDeep: sceneColdDeep,
  hot: sceneHot,
  hotDeep: sceneHotDeep,
});

const gradeOf = ({ sceneGrain, sceneGlow, sceneVignette }: Scene): Grade => ({
  ...RAY_SCENE_GRADE,
  grain: sceneGrain,
  glow: sceneGlow,
  vignette: sceneVignette,
});

function lensOnLongSide(scene: RayScene, { w, h }: Format): Move {
  const { from, to } = raySceneMove(scene, 'lens');
  const turned = Math.max(1, h / w);
  return { from: from * turned, to: to * turned };
}

function depthOf({ src, depth, rgbd }: MediaItem): Pick<ClipCut, 'depth'> {
  if (rgbd) return { depth: `/${src.replace(FILE_ENDING, RAY_SCENE_DEPTH_VIDEO)}` };
  return depth ? { depth: `/${depth}` } : {};
}

function delayed(cut: ClipCut, seconds: number): ClipCut {
  return { ...cut, start: cut.start - seconds };
}

function cutsOf(rayScene: RayScene, media: readonly MediaItem[]): Partial<Record<ClipSlot, ClipCut>> {
  const { world, pictures } = rayScene;
  const { extras } = worldOf(world);
  const cuts: Partial<Record<ClipSlot, ClipCut>> = Object.fromEntries(
    pictureSlotsOf(world).flatMap(slot => {
      const picture = pictures[slot];
      const item = media.find(({ id }) => id === picture?.media);
      if (!picture || !item) return [];
      const cut = { name: `/${item.src}`, start: picture.start, speed: picture.speed };
      return [[slot, extras.includes('depth') ? { ...cut, ...depthOf(item) } : cut]];
    }),
  );
  const { clip } = cuts;
  if (!clip) return cuts;
  if (extras.includes('frozen')) return { ...cuts, left: { ...clip, speed: 0 } };
  const { from, to } = raySceneMove(rayScene, 'echo');
  if (!extras.includes('echo') || Math.max(from, to) <= 0) return cuts;
  return { ...cuts, left: delayed(clip, RAY_SCENE_ECHO_DELAY.red), right: delayed(clip, RAY_SCENE_ECHO_DELAY.blue) };
}

function personOf({ world }: RayScene, { scenePerson }: Scene, media: readonly MediaItem[]): Pick<Shot, 'person'> {
  const figure = media.find(({ id }) => id === scenePerson)?.figure;
  return figure && 'personX' in worldOf(world).params ? { person: `/${figure}` } : {};
}

function letteringOf({ world, words }: RayScene): Pick<Shot, 'words'> {
  const { extras } = worldOf(world);
  if (extras.includes('digits')) return { words: DIGITS };
  return extras.includes('words') ? { words } : {};
}

function neighbourOf(clip: CompiledClip | undefined, format: Format): Neighbour | undefined {
  if (!clip?.rayScene) return undefined;
  const { rayScene, t0, t1 } = clip;
  const { world, moves } = rayScene;
  return { shot: { world, moves: { ...moves, lens: lensOnLongSide(rayScene, format) } }, start: t0, end: t1 };
}

export function sceneFilmAt(compiled: Compiled, media: readonly MediaItem[], time: number): Film | null {
  const clip = compiled.clipAt(time);
  const { rayScene, t0, t1 } = clip;
  if (!rayScene) return null;
  const { format, scene } = compiled.project;
  const { world, moves } = rayScene;
  const place = compiled.clips.indexOf(clip);
  const lens = lensOnLongSide(rayScene, format);
  const pictures = cutsOf(rayScene, media);
  const lettering = letteringOf(rayScene);
  const person = personOf(rayScene, scene, media);
  return {
    palette: paletteOf(scene),
    grade: gradeOf(scene),
    shot: { world, moves: { ...moves, lens }, ...pictures, ...lettering, ...person },
    before: neighbourOf(compiled.clips[place - 1], format),
    after: neighbourOf(compiled.clips[place + 1], format),
    start: t0,
    end: Math.min(t1, DUR),
  };
}
