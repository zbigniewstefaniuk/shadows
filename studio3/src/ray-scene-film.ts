import { RAY_SCENE_DEPTH_VIDEO, RAY_SCENE_ECHO_DELAY, RAY_SCENE_GRADE } from './constants.ts';
import type { Compiled, CompiledClip } from './model/derive.ts';
import { pictureSlotsOf, showsPerson } from './model/ray-scene.ts';
import { neighbourOf, type PlacedScene } from './model/scene-curves.ts';
import { DUR } from './model/song.ts';
import type { Format, MediaItem, RayScene, Scene } from './model/types.ts';
import { moveOf } from './ray-tracer/film/timeline.ts';
import type {
  ClipCut,
  ClipSlot,
  Film,
  Grade,
  Melt,
  Move,
  Neighbour,
  Palette,
  PlacedShot,
  Shot,
} from './ray-tracer/film/types.ts';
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

function lensOnLongSide(shot: Neighbour['shot'], { w, h }: Format): Move {
  const { from, to, curve } = moveOf(shot, 'lens');
  const turned = Math.max(1, h / w);
  const longer = curve?.map(({ v, speedIn = 0, speedOut = 0, ...key }) => ({
    ...key,
    v: v * turned,
    speedIn: speedIn * turned,
    speedOut: speedOut * turned,
  }));
  return { from: from * turned, to: to * turned, ...(longer ? { curve: longer } : {}) };
}

function highestOf({ from, to, curve = [] }: Move): number {
  return Math.max(from, to, ...curve.map(({ v }) => v));
}

function depthOf({ src, depth, rgbd }: MediaItem): Pick<ClipCut, 'depth'> {
  if (rgbd) return { depth: `/${src.replace(FILE_ENDING, RAY_SCENE_DEPTH_VIDEO)}` };
  return depth ? { depth: `/${depth}` } : {};
}

function delayed(cut: ClipCut, seconds: number): ClipCut {
  return { ...cut, start: cut.start - seconds };
}

function cutsOf(
  rayScene: RayScene,
  shot: Neighbour['shot'],
  media: readonly MediaItem[],
): Partial<Record<ClipSlot, ClipCut>> {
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
  if (!extras.includes('echo') || highestOf(moveOf(shot, 'echo')) <= 0) return cuts;
  return { ...cuts, left: delayed(clip, RAY_SCENE_ECHO_DELAY.red), right: delayed(clip, RAY_SCENE_ECHO_DELAY.blue) };
}

function personOf(
  { world, person }: RayScene,
  { scenePerson }: Scene,
  media: readonly MediaItem[],
): Pick<Shot, 'person'> {
  const chosen = person ?? scenePerson;
  const figure = media.find(({ id }) => id === chosen)?.figure;
  return figure && showsPerson(world) ? { person: `/${figure}` } : {};
}

function letteringOf({ world, words }: RayScene): Pick<Shot, 'words'> {
  const { extras } = worldOf(world);
  if (extras.includes('digits')) return { words: DIGITS };
  return extras.includes('words') ? { words } : {};
}

function placedOf({ sourceId, rayScene, t0, t1 }: CompiledClip): PlacedScene | null {
  return rayScene ? { clipId: sourceId, rayScene, start: t0, end: Math.min(t1, DUR) } : null;
}

function spanOf({ project }: Compiled, clip: CompiledClip | undefined): Neighbour | undefined {
  const placed = clip && placedOf(clip);
  if (!placed) return undefined;
  const { shot, ...times } = neighbourOf(project.anim, placed);
  return { ...times, shot: { ...shot, moves: { ...shot.moves, lens: lensOnLongSide(shot, project.format) } } };
}

function placedShot(compiled: Compiled, place: number, media: readonly MediaItem[]): PlacedShot | null {
  const clip = compiled.clips[place];
  const span = spanOf(compiled, clip);
  if (!clip?.rayScene || !span) return null;
  const { rayScene } = clip;
  const pictures = cutsOf(rayScene, span.shot, media);
  const lettering = letteringOf(rayScene);
  const person = personOf(rayScene, compiled.project.scene, media);
  return {
    ...span,
    shot: { ...span.shot, ...pictures, ...lettering, ...person },
    before: spanOf(compiled, compiled.clips[place - 1]),
    after: spanOf(compiled, compiled.clips[place + 1]),
  };
}

const meltStart = ({ shot, end }: PlacedShot): number => end - moveOf(shot, 'melt').from;

export const isMelting = (placed: PlacedShot, time: number): boolean => time > meltStart(placed);

function meltInto(next: PlacedShot | null, placed: PlacedShot, time: number): Melt | undefined {
  if (!next || !isMelting(placed, time)) return undefined;
  const start = meltStart(placed);
  const passed = (time - start) / (placed.end - start);
  return { ...next, share: passed * passed * (3 - 2 * passed) };
}

export function sceneFilmAt(compiled: Compiled, media: readonly MediaItem[], time: number): Film | null {
  const place = compiled.clips.indexOf(compiled.clipAt(time));
  const placed = placedShot(compiled, place, media);
  if (!placed) return null;
  const { scene } = compiled.project;
  return {
    ...placed,
    palette: paletteOf(scene),
    grade: gradeOf(scene),
    melt: meltInto(placedShot(compiled, place + 1, media), placed, time),
  };
}
