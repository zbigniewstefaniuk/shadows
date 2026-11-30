import { clamp } from '../model/song.ts';
import { NMAX, type TargetData } from '../engine/engine.ts';
import { LOGO_ASPECT } from '../constants.ts';
import { BASE_SIZE, buildInverseCdf, dust, hash01, newTarget, sampleInverseCdf, setParticle } from './sampling.ts';

const CANVAS_SIZE = 1024;
const GLYPH = 2;
const INNER = 1;
const DUST_MIN_SIZE = 120;
const LOGO_FIT = 0.5;
const LOGO_HALF = 0.92;

export const LOGO_GEOMETRY = {
  half: LOGO_HALF,
  centerX: clamp(LOGO_ASPECT - 1, 0.2, 0.5) * LOGO_HALF,
  bar: 0.13 * LOGO_HALF,
};

export type Draw = (context: CanvasRenderingContext2D, size: number) => void;
export type InnerTest = (x: number, y: number) => boolean;
export type InnerFill = (target: TargetData, index: number, x: number, y: number, size: number) => boolean;
export type Accent = readonly [number, number, number];

export interface MaskOptions {
  span: number;
  depthJitter: number;
  accent: Accent;
  inner?: InnerTest;
  fill?: InnerFill;
}

export function maskTarget(draw: Draw, options: MaskOptions): TargetData {
  const size = CANVAS_SIZE;
  const count = size * size;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('no 2d canvas');
  draw(context, size);
  const pixels = context.getImageData(0, 0, size, size).data;
  const target = newTarget();
  const span = options.span;
  const classes = new Uint8Array(count);
  let glyphCount = 0;
  let innerCount = 0;
  for (let k = 0; k < count; k++) {
    if (pixels[4 * k + 3] > 100) {
      classes[k] = GLYPH;
      glyphCount++;
    } else if (
      options.inner &&
      options.inner(
        (((k % size) + 0.5) / size) * span - span / 2,
        span / 2 - ((Math.floor(k / size) + 0.5) / size) * span,
      )
    ) {
      classes[k] = INNER;
      innerCount++;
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
  const glyphSize = Math.round(clamp(90 * Math.sqrt(0.85 / Math.max(1e-9, glyphWeight * count)), 30, 96));
  const innerSize = Math.round(clamp(BASE_SIZE * Math.sqrt(1 / Math.max(1e-9, innerWeight * count)), 30, 96));
  const accent = options.accent;
  for (let i = 0; i < NMAX; i++) {
    const sample = sampleInverseCdf(cdf, i);
    const k = sample.row * size + sample.column;
    const x = ((sample.column + sample.fractionX) / size - 0.5) * span;
    const y = (0.5 - (sample.row + sample.fractionY) / size) * span;
    if (classes[k] === GLYPH) {
      const hot = pixels[4 * k + 1] < 128;
      const brightness = 225 + 30 * hash01(i * 9.7);
      setParticle(target, i, {
        x,
        y,
        z: (hash01(i * 6.3) - 0.5) * options.depthJitter,
        w: 1,
        r: hot ? accent[0] * 255 : brightness,
        g: hot ? accent[1] * 255 : brightness,
        b: hot ? accent[2] * 255 : brightness,
        size: glyphSize,
      });
    } else if (classes[k] === INNER && options.fill) {
      if (!options.fill(target, i, x, y, innerSize)) dust(target, i, 1.7, 5.5, 0.2);
    } else dust(target, i, 1.7, 5.5, 0.2);
  }
  return target;
}

export function fitTarget(target: TargetData, scale: number): TargetData {
  const positions = target.pos;
  const colors = target.col;
  for (let i = 0; i < NMAX; i++) {
    const offset = 4 * i;
    if (colors[offset + 3] >= DUST_MIN_SIZE) continue;
    positions[offset] *= scale;
    positions[offset + 1] *= scale;
    positions[offset + 2] *= scale;
    colors[offset + 3] = Math.max(8, Math.round(colors[offset + 3] * scale));
  }
  return target;
}

export const fitLogo = (target: TargetData): TargetData => fitTarget(target, LOGO_FIT);

export function drawLogo(context: CanvasRenderingContext2D, size: number): void {
  const scale = size / 2.8;
  context.save();
  context.translate(size / 2, size / 2);
  context.scale(scale, -scale);
  context.strokeStyle = '#fff';
  context.lineWidth = LOGO_GEOMETRY.bar;
  context.lineJoin = 'miter';
  for (const centerX of [-LOGO_GEOMETRY.centerX, LOGO_GEOMETRY.centerX]) {
    context.beginPath();
    context.moveTo(centerX, LOGO_GEOMETRY.half);
    context.lineTo(centerX + LOGO_GEOMETRY.half, 0);
    context.lineTo(centerX, -LOGO_GEOMETRY.half);
    context.lineTo(centerX - LOGO_GEOMETRY.half, 0);
    context.closePath();
    context.stroke();
  }
  context.restore();
}

export function drawTitle(lines: string[], hotWord: string | null): Draw {
  return (context, size) => {
    const setFont = (pixels: number) => {
      context.font = `700 ${pixels}px Bahnschrift, "Arial Narrow", sans-serif`;
      context.fontStretch = 'condensed';
    };
    let fontSize = lines.length > 1 ? 210 : 230;
    context.textBaseline = 'middle';
    setFont(fontSize);
    context.letterSpacing = '6px';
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
  for (let i = 0; i < NMAX; i++) dust(target, i, 0.6, 6.5, 0.55);
  return target;
}
