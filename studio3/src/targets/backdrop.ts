import { BACKDROP_ISLAND_RADIUS, BACKDROP_ISLAND_WEIGHT, PERSON_BACKDROP_COVERAGE } from '../constants.ts';
import { pushPull, rangeFilter } from './image-ops.ts';

export interface Backdrop {
  ring: Uint8Array;
  plate: Float32Array;
  uncovered: Float32Array;
}

function withoutSmallParts(mask: Float32Array, width: number, height: number, radius: number): Float32Array {
  return rangeFilter(rangeFilter(mask, width, height, radius).min, width, height, radius).max;
}

function wallWeight(
  covered: Float32Array,
  things: Float32Array,
  width: number,
  height: number,
  radius: number,
): Float32Array {
  const uncovered = covered.map(value => 1 - value);
  const openWall = withoutSmallParts(uncovered, width, height, radius);
  const largeThings = withoutSmallParts(things, width, height, radius);
  return uncovered.map((visible, k) =>
    openWall[k] && largeThings[k] >= things[k] ? visible : visible * BACKDROP_ISLAND_WEIGHT,
  );
}

function platePixels(color: Float32Array, z: Float32Array): Float32Array {
  const pixels = new Float32Array(z.length * 4);
  for (let k = 0; k < z.length; k++) {
    for (let c = 0; c < 3; c++) pixels[4 * k + c] = color[3 * k + c];
    pixels[4 * k + 3] = z[k];
  }
  return pixels;
}

export function backdropBehind(
  z: Float32Array,
  color: Float32Array,
  subject: Float32Array,
  person: Float32Array | null,
  strands: Float32Array | null,
  things: Float32Array,
  width: number,
  height: number,
  reach: (radius: number) => number,
): Backdrop {
  const covered = rangeFilter(subject, width, height, 2).max;
  const outline = person ? rangeFilter(person, width, height, 2).max : covered;
  const coveredByPerson = strands ? outline.map((value, k) => (value || strands[k] > 0 ? 1 : 0)) : outline;
  const front = person ?? subject;
  const ring = Uint8Array.from(covered, (value, k) =>
    (value > 0 && !subject[k]) || (coveredByPerson[k] > 0 && !front[k]) ? 1 : 0,
  );
  const uncovered = covered.map(value => (value > 0 ? 0 : 1));
  const plate = pushPull(platePixels(color, z), uncovered, width, height, 4);
  if (!person) return { ring, plate, uncovered };
  const wall = wallWeight(coveredByPerson, things, width, height, reach(BACKDROP_ISLAND_RADIUS));
  const wallColor = pushPull(color, wall, width, height, 3, PERSON_BACKDROP_COVERAGE);
  const wallZ = pushPull(z, wall, width, height, 1);
  for (let k = 0; k < z.length; k++) {
    if (!subject[k]) z[k] = wallZ[k];
    if (!coveredByPerson[k]) continue;
    for (let c = 0; c < 3; c++) plate[4 * k + c] = wallColor[3 * k + c];
    plate[4 * k + 3] = wallZ[k];
  }
  return { ring, plate, uncovered };
}
