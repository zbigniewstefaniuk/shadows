import type { TargetData } from '../engine/engine.ts';
import { VARIANTS } from '../model/project.ts';
import type { MediaItem, Variant } from '../model/types.ts';
import { coverDepth, depthLayers, loadDepth } from './depthLayers.ts';
import { portrait } from './portrait.ts';
import { coverPixels, loadImage, setParticle } from './sampling.ts';
import {
  drawLogo,
  drawTitle,
  fitLogo,
  LOGO_GEOMETRY,
  maskTarget,
  nebula,
  type Accent,
  type InnerFill,
} from './shapes.ts';
import { getVideo, videoPlane } from './video.ts';

export { forgetVideo } from './video.ts';

const COMBO_PHOTO = 'p6';
const COMBO_GRID = 600;
const COMBO_FOCUS_X = 0.45;
const COMBO_FOCUS_Y = 0.3;
const LOGO_SPAN = 2.8;
const TITLE_SPAN = 1.35;

let mediaList: MediaItem[] = [];
let accent: Accent = VARIANTS.wyhi.accent;

export const setTargetMedia = (list: MediaItem[]): void => {
  mediaList = list;
};

export const setTargetVariant = (variant: Variant): void => {
  accent = VARIANTS[variant].accent;
};

const title = (lines: string[], hotWord: string | null): TargetData =>
  maskTarget(drawTitle(lines, hotWord), { span: TITLE_SPAN, depthJitter: 0.03, accent });

async function combo(): Promise<TargetData> {
  const media = mediaList.find(item => item.id === COMBO_PHOTO);
  if (!media) throw new Error('unknown subject ' + COMBO_PHOTO);
  const grid = COMBO_GRID;
  const image = await loadImage(media.src);
  const depth = await loadDepth(media, true);
  const layers = depthLayers(
    coverPixels(image, grid, grid, COMBO_FOCUS_X, COMBO_FOCUS_Y),
    coverDepth(depth, grid, grid, COMBO_FOCUS_X, COMBO_FOCUS_Y),
    grid,
    grid,
  );
  const logo = LOGO_GEOMETRY;
  const inLeftDiamond = (x: number, y: number) => Math.abs(x + logo.centerX) + Math.abs(y) < logo.half - logo.bar * 0.9;
  const fill: InnerFill = (target, index, x, y, size) => {
    if (!inLeftDiamond(x, y)) return false;
    const column = Math.min(grid - 1, Math.floor(((x + logo.centerX + logo.half) / (2 * logo.half)) * grid));
    const row = Math.min(grid - 1, Math.floor(((logo.half - y) / (2 * logo.half)) * grid));
    const k = row * grid + column;
    const fromPlate = layers.ring[k] === 1;
    const source = fromPlate ? layers.plate : layers.color;
    const sourceIndex = fromPlate ? 4 * k : 3 * k;
    setParticle(target, index, {
      x,
      y,
      z: layers.z[k] * 0.5,
      w: 0.25 + 0.75 * layers.foreground[k],
      r: source[sourceIndex],
      g: source[sourceIndex + 1],
      b: source[sourceIndex + 2],
      size,
    });
    return true;
  };
  return fitLogo(maskTarget(drawLogo, { span: LOGO_SPAN, depthJitter: 0.1, accent, inner: inLeftDiamond, fill }));
}

export async function buildTarget(id: string): Promise<TargetData> {
  if (id === 'nebula') return nebula();
  if (id === 'logo') return fitLogo(maskTarget(drawLogo, { span: LOGO_SPAN, depthJitter: 0.1, accent }));
  if (id === 'title') return title(['WHERE YOUR', 'HEART IS'], 'HEART');
  if (id === 'js') return title(['JOHN', 'SUMMIT'], null);
  if (id === 'eo') return title(['EXPERTS', 'ONLY'], null);
  if (id === 'combo') return combo();
  const media = mediaList.find(item => item.id === id);
  if (!media) throw new Error('unknown subject ' + id);
  if (media.type === 'photo') return portrait(await loadImage(media.src), await loadDepth(media), media.fx, media.fy);
  const video = await getVideo(media);
  const stack = video.rgbd ? video.rgbd.stack || 2 : 1;
  const target = videoPlane(video.el.videoWidth / (video.el.videoHeight / stack), video.rgbd);
  target.video = video;
  return target;
}
