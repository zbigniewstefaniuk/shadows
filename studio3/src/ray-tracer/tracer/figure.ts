import { FIGURE } from '../constants.ts';
import { setSampling } from './gl.ts';
import { loadPhoto } from './pictures.ts';

export interface Figure {
  readonly texture: WebGLTexture;
  readonly hand: readonly number[];
}

const HIGHEST_VALUE = 65535;
const CHANNELS = 4;

export async function openFigure(gl: WebGL2RenderingContext, address: string): Promise<Figure> {
  const drawing = await loadPhoto(address);
  const { width } = drawing;
  const height = drawing.height / FIGURE.sheets;
  const context = new OffscreenCanvas(width, drawing.height).getContext('2d');
  if (!context) throw new Error(`The figure ${address} cannot be read`);
  context.drawImage(drawing, 0, 0);
  const { data } = context.getImageData(0, 0, width, drawing.height);
  const metresAt = (sheet: number, pixel: number): number => {
    const start = (sheet * width * height + pixel) * CHANNELS;
    const share = ((data[start] ?? 0) * 256 + (data[start + 1] ?? 0)) / HIGHEST_VALUE;
    return (share * 2 - 1) * FIGURE.reach;
  };
  const shape = Float32Array.from({ length: width * height * CHANNELS }, (_, index) => {
    const sheet = index % CHANNELS;
    return sheet < FIGURE.sheets ? metresAt(sheet, Math.floor(index / CHANNELS)) : 1;
  });
  const texture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.FLOAT, shape);
  setSampling(gl, gl.TEXTURE_2D, gl.LINEAR, gl.CLAMP_TO_EDGE);
  const handRow = Math.round(height - FIGURE.floorRows - FIGURE.handHeight / FIGURE.step);
  const outermost = Array.from({ length: width }, (_, column) => column).findLast(
    column => metresAt(0, handRow * width + column) < 0,
  );
  const across = ((outermost ?? width / 2) - width / 2) * FIGURE.step - FIGURE.palm;
  return { texture, hand: [across, FIGURE.handHeight, 0] };
}
