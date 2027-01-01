import { NOISE } from '../constants.ts';
import { setSampling } from './gl.ts';

const CHANNELS = 4;

function createRandom(): () => number {
  let state: number = NOISE.seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

function smooth(share: number): number {
  return share * share * (3 - 2 * share);
}

function mix(a: number, b: number, share: number): number {
  return a + (b - a) * share;
}

interface Step {
  readonly from: number;
  readonly to: number;
  readonly share: number;
}

function stepsAlong(cells: number): readonly Step[] {
  const spacing = NOISE.size / cells;
  return Array.from({ length: NOISE.size }, (_, index) => {
    const from = Math.floor(index / spacing);
    return { from, to: (from + 1) % cells, share: smooth(index / spacing - from) };
  });
}

function addOctave(sum: Float32Array, cells: number, strength: number, random: () => number): void {
  const grid = Float32Array.from({ length: cells ** 3 }, random);
  const steps = stepsAlong(cells);
  let index = 0;
  for (const deep of steps) {
    for (const up of steps) {
      const nearLow = (up.from + deep.from * cells) * cells;
      const nearHigh = (up.to + deep.from * cells) * cells;
      const farLow = (up.from + deep.to * cells) * cells;
      const farHigh = (up.to + deep.to * cells) * cells;
      for (const { from, to, share } of steps) {
        const near = mix(
          mix(grid[nearLow + from], grid[nearLow + to], share),
          mix(grid[nearHigh + from], grid[nearHigh + to], share),
          up.share,
        );
        const far = mix(
          mix(grid[farLow + from], grid[farLow + to], share),
          mix(grid[farHigh + from], grid[farHigh + to], share),
          up.share,
        );
        sum[index] += strength * mix(near, far, deep.share);
        index++;
      }
    }
  }
}

function noiseChannel(random: () => number): Float32Array {
  const sum = new Float32Array(NOISE.size ** 3);
  NOISE.cells.forEach((cells, octave) => addOctave(sum, cells, NOISE.falloff ** octave, random));
  let lowest = Number.POSITIVE_INFINITY;
  let highest = Number.NEGATIVE_INFINITY;
  for (const value of sum) {
    lowest = Math.min(lowest, value);
    highest = Math.max(highest, value);
  }
  return sum.map(value => (255 * (value - lowest)) / (highest - lowest));
}

function noisePixels(): Uint8Array<ArrayBuffer> {
  const random = createRandom();
  const pixels = new Uint8Array(NOISE.size ** 3 * CHANNELS);
  for (let channel = 0; channel < CHANNELS; channel++) {
    noiseChannel(random).forEach((value, index) => {
      pixels[index * CHANNELS + channel] = value;
    });
  }
  return pixels;
}

export function createNoiseTexture(gl: WebGL2RenderingContext): WebGLTexture {
  const pixels = noisePixels();
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_3D, texture);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, NOISE.size, NOISE.size, NOISE.size, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  setSampling(gl, gl.TEXTURE_3D, gl.LINEAR, gl.REPEAT);
  return texture;
}
