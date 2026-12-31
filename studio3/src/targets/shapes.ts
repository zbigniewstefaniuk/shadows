import { clamp } from '../model/song.ts';
import { type TargetData } from '../engine/engine.ts';
import {
  BASE_SIZE,
  DUST_MIN_SIZE,
  GLYPH_BRIGHTNESS,
  GLYPH_LARGEST_PARTICLE,
  GLYPH_SMALLEST_PARTICLE,
  GLYPH_THICKNESS_SHARE,
  GLYPH_WEIGHT,
  LOGO_PHOTO_BLEED,
  MASK_DARK_MAX,
  MASK_GLYPH_MIN_ALPHA,
  MAX_PARTICLES,
  SHAPE_CANVAS_SIZE,
  TITLE_LETTER_SPACING_EM,
  TITLE_SPAN,
} from '../constants.ts';
import type { Rgb } from '../model/types.ts';
import type { DepthLayers } from './depth-layers.ts';
import { buildInverseCdf, dust, hash01, newTarget, sampleInverseCdf, setParticle } from './sampling.ts';

const GLYPH = 2;
const INNER = 1;

type Draw = (context: OffscreenCanvasRenderingContext2D, size: number) => void;

export interface WindowPhoto {
  layers: DepthLayers;
  grid: number;
}

interface MaskOptions {
  span: number;
  depthJitter: number;
  accent: Rgb;
  photo?: WindowPhoto;
}

interface PixelBounds {
  minColumn: number;
  maxColumn: number;
  minRow: number;
  maxRow: number;
}

interface PhotoFrame {
  left: number;
  top: number;
  side: number;
}

function photoFrame(bounds: PixelBounds, size: number, span: number): PhotoFrame {
  const toUnits = (pixels: number) => (pixels / size) * span;
  const left = toUnits(bounds.minColumn) - span / 2;
  const right = toUnits(bounds.maxColumn + 1) - span / 2;
  const top = span / 2 - toUnits(bounds.minRow);
  const bottom = span / 2 - toUnits(bounds.maxRow + 1);
  const side = Math.max(right - left, top - bottom) * LOGO_PHOTO_BLEED;
  return { left: (left + right) / 2 - side / 2, top: (top + bottom) / 2 + side / 2, side };
}

function photoParticle(
  target: TargetData,
  index: number,
  position: { x: number; y: number; size: number },
  photo: WindowPhoto,
  frame: PhotoFrame,
): void {
  const grid = photo.grid;
  const layers = photo.layers;
  const column = clamp(Math.floor(((position.x - frame.left) / frame.side) * grid), 0, grid - 1);
  const row = clamp(Math.floor(((frame.top - position.y) / frame.side) * grid), 0, grid - 1);
  const k = row * grid + column;
  const fromPlate = layers.ring[k] === 1;
  const source = fromPlate ? layers.plate : layers.color;
  const sourceIndex = fromPlate ? 4 * k : 3 * k;
  setParticle(target, index, {
    x: position.x,
    y: position.y,
    z: layers.z[k] * 0.5,
    w: 0.25 + 0.75 * layers.foreground[k],
    r: source[sourceIndex],
    g: source[sourceIndex + 1],
    b: source[sourceIndex + 2],
    size: position.size,
  });
}

export function maskTarget(draw: Draw, options: MaskOptions): TargetData {
  const size = SHAPE_CANVAS_SIZE;
  const count = size * size;
  const context = new OffscreenCanvas(size, size).getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('no 2d canvas');
  draw(context, size);
  const pixels = context.getImageData(0, 0, size, size).data;
  const target = newTarget();
  const span = options.span;
  const photo = options.photo;
  if (!photo) {
    target.thicknessShare = GLYPH_THICKNESS_SHARE;
    target.fp = [0, 0, 0];
  }
  const classes = new Uint8Array(count);
  const bounds: PixelBounds = { minColumn: size, maxColumn: -1, minRow: size, maxRow: -1 };
  let glyphCount = 0;
  let innerCount = 0;
  for (let k = 0; k < count; k++) {
    if (pixels[4 * k + 3] <= MASK_GLYPH_MIN_ALPHA) continue;
    const dark = Math.max(pixels[4 * k], pixels[4 * k + 1], pixels[4 * k + 2]) <= MASK_DARK_MAX;
    if (!dark) {
      classes[k] = GLYPH;
      glyphCount++;
    } else if (photo) {
      classes[k] = INNER;
      innerCount++;
      const column = k % size;
      const row = Math.floor(k / size);
      bounds.minColumn = Math.min(bounds.minColumn, column);
      bounds.maxColumn = Math.max(bounds.maxColumn, column);
      bounds.minRow = Math.min(bounds.minRow, row);
      bounds.maxRow = Math.max(bounds.maxRow, row);
    }
  }
  const glyphShare = glyphCount ? 0.58 : 0;
  const innerShare = innerCount ? 0.3 : 0;
  const glyphWeight = glyphCount ? glyphShare / glyphCount : 0;
  const innerWeight = innerCount ? innerShare / innerCount : 0;
  const dustWeight = (1 - glyphShare - innerShare) / Math.max(1, count - glyphCount - innerCount);
  const density = new Float64Array(count);
  for (let k = 0; k < count; k++)
    density[k] = classes[k] === GLYPH ? glyphWeight : classes[k] === INNER ? innerWeight : dustWeight;
  const cdf = buildInverseCdf(density, size, size);
  const glyphSpread = clamp(90 * Math.sqrt(0.85 / Math.max(1e-9, glyphWeight * count)), GLYPH_SMALLEST_PARTICLE, 96);
  const glyphSize = Math.min(Math.round(glyphSpread * (span / TITLE_SPAN)), DUST_MIN_SIZE - 1);
  const innerSize = Math.round(clamp(BASE_SIZE * Math.sqrt(1 / Math.max(1e-9, innerWeight * count)), 30, 96));
  const frame = innerCount ? photoFrame(bounds, size, span) : null;
  const accent = options.accent;
  for (let i = 0; i < MAX_PARTICLES; i++) {
    const sample = sampleInverseCdf(cdf, i);
    const k = sample.row * size + sample.column;
    const x = ((sample.column + sample.fractionX) / size - 0.5) * span;
    const y = (0.5 - (sample.row + sample.fractionY) / size) * span;
    if (classes[k] === GLYPH) {
      const hot = pixels[4 * k + 1] < 128;
      const brightness = GLYPH_BRIGHTNESS * (225 + 30 * hash01(i * 9.7));
      const accentBrightness = GLYPH_BRIGHTNESS * 255;
      setParticle(target, i, {
        x,
        y,
        z: (hash01(i * 6.3) - 0.5) * options.depthJitter,
        w: GLYPH_WEIGHT,
        r: hot ? accent[0] * accentBrightness : brightness,
        g: hot ? accent[1] * accentBrightness : brightness,
        b: hot ? accent[2] * accentBrightness : brightness,
        size: glyphSize,
      });
    } else if (classes[k] === INNER && photo && frame)
      photoParticle(target, i, { x, y, size: innerSize }, photo, frame);
    else dust(target, i, 1.7, 5.5, 0.2);
  }
  return target;
}

export function fitTarget(target: TargetData, scale: number): TargetData {
  const positions = target.pos;
  const colors = target.col;
  for (let i = 0; i < MAX_PARTICLES; i++) {
    const offset = 4 * i;
    if (colors[offset + 3] >= DUST_MIN_SIZE) continue;
    positions[offset] *= scale;
    positions[offset + 1] *= scale;
    positions[offset + 2] *= scale;
    colors[offset + 3] = clamp(Math.round(colors[offset + 3] * scale), 8, GLYPH_LARGEST_PARTICLE);
  }
  return target;
}

export function drawContained(image: ImageBitmap): Draw {
  return (context, size) => {
    const scale = Math.min(size / image.width, size / image.height);
    const width = image.width * scale;
    const height = image.height * scale;
    context.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
  };
}

export function drawTitle(lines: string[], hotWord: string | null): Draw {
  return (context, size) => {
    const setFont = (pixels: number) => {
      context.font = `700 ${pixels}px Bahnschrift, "Arial Narrow", sans-serif`;
      context.fontStretch = 'condensed';
      context.letterSpacing = `${pixels * TITLE_LETTER_SPACING_EM}px`;
    };
    let fontSize = lines.length > 1 ? 210 : 230;
    context.textBaseline = 'middle';
    setFont(fontSize);
    const widest = Math.max(...lines.map(line => context.measureText(line).width));
    if (widest > size * 0.8) {
      fontSize = Math.floor((fontSize * size * 0.8) / widest);
      setFont(fontSize);
    }
    lines.forEach((line, index) => {
      const y = size / 2 + (index - (lines.length - 1) / 2) * fontSize * 1.02;
      let x = size / 2 - context.measureText(line).width / 2;
      context.textAlign = 'left';
      for (const word of line.split(' ')) {
        context.fillStyle = word === hotWord ? '#ff0000' : '#ffffff';
        context.fillText(word, x, y);
        x += context.measureText(word + ' ').width;
      }
    });
  };
}

export function nebula(): TargetData {
  const target = newTarget();
  for (let i = 0; i < MAX_PARTICLES; i++) dust(target, i, 0.6, 6.5, 0.55);
  return target;
}

export function emptyCloud(): TargetData {
  const target = nebula();
  target.col.fill(0);
  return target;
}
