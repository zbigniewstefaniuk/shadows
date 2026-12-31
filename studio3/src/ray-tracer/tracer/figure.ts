import { FIGURE, SOLID_FIGURE } from '../constants.ts';
import { setSampling } from './gl.ts';
import { loadPhoto } from './pictures.ts';

export interface Figure {
  readonly sheets?: WebGLTexture;
  readonly body?: WebGLTexture;
  readonly outfit?: WebGLTexture;
  readonly hand: readonly number[];
}

const HIGHEST_VALUE = 65535;
const CHANNELS = 4;

function readPixels(drawing: ImageBitmap, top: number, height: number): Uint8ClampedArray {
  const context = new OffscreenCanvas(drawing.width, height).getContext('2d');
  if (!context) throw new Error('The figure cannot be read');
  context.drawImage(drawing, 0, -top);
  return context.getImageData(0, 0, drawing.width, height).data;
}

function readValues(drawing: ImageBitmap, height: number): (pixel: number) => number {
  const data = readPixels(drawing, 0, height);
  return pixel => (data[pixel * CHANNELS] ?? 0) * 256 + (data[pixel * CHANNELS + 1] ?? 0);
}

function openSheets(gl: WebGL2RenderingContext, drawing: ImageBitmap): Figure {
  const { width } = drawing;
  const height = drawing.height / FIGURE.sheets;
  const valueAt = readValues(drawing, drawing.height);
  const metresAt = (sheet: number, pixel: number): number =>
    ((valueAt(sheet * width * height + pixel) / HIGHEST_VALUE) * 2 - 1) * FIGURE.reach;
  const shape = Float32Array.from({ length: width * height * CHANNELS }, (_, index) => {
    const sheet = index % CHANNELS;
    return sheet < FIGURE.sheets ? metresAt(sheet, Math.floor(index / CHANNELS)) : 1;
  });
  const sheets = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, sheets);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.FLOAT, shape);
  setSampling(gl, gl.TEXTURE_2D, gl.LINEAR, gl.CLAMP_TO_EDGE);
  const handRow = Math.round(height - FIGURE.floorRows - FIGURE.handHeight / FIGURE.step);
  const outermost = Array.from({ length: width }, (_, column) => column).findLast(
    column => metresAt(0, handRow * width + column) < 0,
  );
  const across = ((outermost ?? width / 2) - width / 2) * FIGURE.step - FIGURE.palm;
  return { sheets, hand: [across, FIGURE.handHeight, 0] };
}

function openOutfit(gl: WebGL2RenderingContext, drawing: ImageBitmap, top: number): WebGLTexture {
  const width = drawing.width / 2;
  const height = drawing.height - top;
  const pixels = readPixels(drawing, top, height);
  const lineLength = width * CHANNELS;
  const painted = new Uint8Array(lineLength * height);
  for (let row = 0; row < height; row++) {
    const to = row * lineLength;
    const colours = row * drawing.width * CHANNELS;
    const depths = colours + lineLength;
    painted.set(pixels.subarray(colours, depths), to);
    for (let offset = 0; offset < lineLength; offset += CHANNELS)
      painted[to + offset + CHANNELS - 1] = pixels[depths + offset] ?? 0;
  }
  const texture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, painted);
  setSampling(gl, gl.TEXTURE_2D, gl.LINEAR, gl.CLAMP_TO_EDGE);
  return texture;
}

function openSolid(gl: WebGL2RenderingContext, drawing: ImageBitmap): Figure {
  const { columns, rows, slices, tilesAcross, step, low, unit, surfaceValue } = SOLID_FIGURE;
  const top = Math.ceil(slices / tilesAcross) * rows;
  const valueAt = readValues(drawing, top);
  const distances = new Float32Array(columns * rows * slices);
  for (let slice = 0; slice < slices; slice++) {
    const tileTop = Math.floor(slice / tilesAcross) * rows;
    const tileLeft = (slice % tilesAcross) * columns;
    for (let row = 0; row < rows; row++) {
      const from = (tileTop + row) * drawing.width + tileLeft;
      const to = (slice * rows + row) * columns;
      for (let column = 0; column < columns; column++)
        distances[to + column] = (valueAt(from + column) - surfaceValue) * unit;
    }
  }
  const body = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_3D, body);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.R16F, columns, rows, slices, 0, gl.RED, gl.FLOAT, distances);
  setSampling(gl, gl.TEXTURE_3D, gl.LINEAR, gl.CLAMP_TO_EDGE);
  const handRow = Math.floor((FIGURE.handHeight - low[1]) / step);
  const depths = Array.from({ length: slices }, (_, slice) => slice);
  const depthsInside = (column: number) =>
    depths.filter(slice => (distances[(slice * rows + handRow) * columns + column] ?? 0) < 0);
  const outermost = Array.from({ length: columns }, (_, column) => column).findLast(
    column => depthsInside(column).length > 0,
  );
  const palm = Math.round((outermost ?? columns / 2) - FIGURE.palm / step);
  const inside = depthsInside(palm);
  const middle = inside.reduce((sum, slice) => sum + slice, 0) / Math.max(1, inside.length);
  const hand = [low[0] + palm * step, FIGURE.handHeight, low[2] + middle * step];
  return { body, outfit: openOutfit(gl, drawing, top), hand };
}

export async function openFigure(gl: WebGL2RenderingContext, address: string): Promise<Figure> {
  const drawing = await loadPhoto(address);
  const isSolid = drawing.width === SOLID_FIGURE.columns * SOLID_FIGURE.tilesAcross;
  return isSolid ? openSolid(gl, drawing) : openSheets(gl, drawing);
}
