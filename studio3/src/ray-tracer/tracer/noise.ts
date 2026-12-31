import { NOISE } from '../constants.ts';
import { setSampling } from './gl.ts';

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

function addOctave(sum: Float32Array, cells: number, strength: number, random: () => number): void {
  const size = NOISE.size;
  const grid = Float32Array.from({ length: cells ** 3 }, random);
  const spacing = size / cells;
  const corner = (x: number, y: number, z: number) =>
    grid[(x % cells) + (y % cells) * cells + (z % cells) * cells * cells] ?? 0;
  for (let index = 0; index < sum.length; index++) {
    const x = (index % size) / spacing;
    const y = (Math.floor(index / size) % size) / spacing;
    const z = Math.floor(index / (size * size)) / spacing;
    const left = Math.floor(x);
    const low = Math.floor(y);
    const near = Math.floor(z);
    const across = smooth(x - left);
    const upward = smooth(y - low);
    const row = (up: number, deep: number) =>
      mix(corner(left, low + up, near + deep), corner(left + 1, low + up, near + deep), across);
    const layer = (deep: number) => mix(row(0, deep), row(1, deep), upward);
    sum[index] = (sum[index] ?? 0) + strength * mix(layer(0), layer(1), smooth(z - near));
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

export function createNoiseTexture(gl: WebGL2RenderingContext): WebGLTexture {
  const random = createRandom();
  const channels = Array.from({ length: 4 }, () => noiseChannel(random));
  const pixels = Uint8Array.from({ length: NOISE.size ** 3 * 4 }, (_, index) => {
    return channels[index % 4]?.[Math.floor(index / 4)] ?? 0;
  });
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_3D, texture);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, NOISE.size, NOISE.size, NOISE.size, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  setSampling(gl, gl.TEXTURE_3D, gl.LINEAR, gl.REPEAT);
  return texture;
}
