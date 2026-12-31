import { LETTERING } from '../constants.ts';
import { setSampling } from './gl.ts';

export interface Lettering {
  readonly texture: WebGLTexture;
  readonly aspect: number;
  readonly letterEnds: readonly number[];
}

const UNREACHED = 1e20;

function spreadLine(grid: Float64Array, offset: number, stride: number, length: number): void {
  const line = Float64Array.from({ length }, (_, index) => grid[offset + index * stride] ?? UNREACHED);
  const peaks = new Int32Array(length);
  const borders = new Float64Array(length + 1);
  const height = (index: number) => (line[index] ?? UNREACHED) + index * index;
  const border = (left: number, right: number) => (height(right) - height(left)) / (2 * (right - left));
  borders[0] = -UNREACHED;
  borders[1] = UNREACHED;
  let last = 0;
  for (let index = 1; index < length; index++) {
    let crossing = border(peaks[last] ?? 0, index);
    while (last > 0 && crossing <= (borders[last] ?? 0)) {
      last--;
      crossing = border(peaks[last] ?? 0, index);
    }
    last++;
    peaks[last] = index;
    borders[last] = crossing;
    borders[last + 1] = UNREACHED;
  }
  let peak = 0;
  for (let index = 0; index < length; index++) {
    while ((borders[peak + 1] ?? UNREACHED) < index) peak++;
    const nearest = peaks[peak] ?? 0;
    grid[offset + index * stride] = (index - nearest) ** 2 + (line[nearest] ?? UNREACHED);
  }
}

function distances(coverage: Uint8ClampedArray, width: number, height: number, side: 'outside' | 'inside') {
  const grid = Float64Array.from({ length: width * height }, (_, index) => {
    const covered = (coverage[index * 4 + 3] ?? 0) / 255;
    const share = side === 'outside' ? covered : 1 - covered;
    if (share <= 0) return UNREACHED;
    return Math.max(0, 0.5 - share) ** 2;
  });
  for (let column = 0; column < width; column++) spreadLine(grid, column, width, height);
  for (let row = 0; row < height; row++) spreadLine(grid, row * width, 1, width);
  return grid;
}

export function createLettering(gl: WebGL2RenderingContext, words: string): Lettering {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('This browser cannot draw text');
  const style = () => {
    context.font = LETTERING.font;
    context.letterSpacing = `${LETTERING.spacing}px`;
    context.textBaseline = 'alphabetic';
  };
  style();
  const size = context.measureText(words);
  canvas.width = Math.ceil(size.width) + 2 * LETTERING.margin;
  canvas.height = Math.ceil(size.actualBoundingBoxAscent + size.actualBoundingBoxDescent) + 2 * LETTERING.margin;
  style();
  context.fillText(words, LETTERING.margin, LETTERING.margin + size.actualBoundingBoxAscent);
  const { width, height } = canvas;
  const coverage = context.getImageData(0, 0, width, height).data;
  const outside = distances(coverage, width, height, 'outside');
  const inside = distances(coverage, width, height, 'inside');
  const field = Float32Array.from(outside, (value, index) => {
    return (Math.sqrt(value) - Math.sqrt(inside[index] ?? 0)) / width;
  });
  const texture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, width, height, 0, gl.RED, gl.FLOAT, field);
  setSampling(gl, gl.TEXTURE_2D, gl.LINEAR, gl.CLAMP_TO_EDGE);
  const letterEnds = Array.from({ length: words.length + 1 }, (_, count) => {
    return (LETTERING.margin + context.measureText(words.slice(0, count)).width) / width;
  });
  return { texture, aspect: width / height, letterEnds };
}

export function typedEdge({ letterEnds }: Lettering, typed: number): number {
  return letterEnds[Math.floor(typed * (letterEnds.length - 1) + 1e-6)] ?? 1;
}
