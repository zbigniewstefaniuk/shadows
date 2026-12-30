import { smooth } from '../model/song.ts';
import { BODY_RAMP, PERSON_EDGE_BAND, PERSON_FILL_BLUR, PERSON_OUTLINE_BLUR } from '../constants.ts';
import { backdropBehind, type Backdrop } from './backdrop.ts';
import { bodyUnderlap, type BodyUnderlap, roundPerson, steadyOutline, thingVolume } from './body-shape.ts';
import {
  detachPerson,
  type FrameGeo,
  geoDepth,
  personMask,
  relief,
  smoothWithinSurfaces,
  snapEdges,
} from './depth-cleanup.ts';
import { capThin, softenSteps, splitDepth } from './image-ops.ts';
import { mirroredBack, type MirroredBack, surfaceStretch } from './mirrored-back.ts';
import { hairStrands, type HairStrands, nearHair, strandShare } from './hair-strands.ts';
import { detailField, fillColor, outlineDepths, outlineMask, type OutlineMask, unmixedColors } from './outline.ts';

export interface Cutout {
  matte: Float32Array;
  hair: Float32Array | null;
}

export interface DepthLayers extends OutlineMask, Pick<Backdrop, 'ring' | 'plate'> {
  threshold: number;
  foreground: Float32Array;
  person: Float32Array | null;
  z: Float32Array;
  color: Float32Array;
  fill: Float32Array;
  detail: Float32Array;
  occlusionDepths: number[];
  volume: Float32Array | null;
  underlap: BodyUnderlap | null;
  mirror: MirroredBack | null;
  stretch: Float32Array | null;
  strands: HairStrands | null;
  realScale: boolean;
}

function colorOf(pixels: Uint8ClampedArray, count: number): Float32Array {
  const color = new Float32Array(count * 3);
  for (let k = 0; k < count; k++) for (let c = 0; c < 3; c++) color[3 * k + c] = pixels[4 * k + c];
  return color;
}

export function depthLayers(
  pixels: Uint8ClampedArray,
  depth: Float32Array,
  width: number,
  height: number,
  geo: FrameGeo | null = null,
  radiusScale = 1,
  cutout: Cutout | null = null,
): DepthLayers {
  const reach = (radius: number) => Math.max(1, Math.round(radius * radiusScale));
  const color = colorOf(pixels, width * height);
  const person = cutout && personMask(cutout.matte);
  const hairiness = person && cutout.hair && nearHair(cutout.hair, width, height, reach);
  const strandShares = person && hairiness && strandShare(cutout.matte, person, hairiness);
  const smoothed = smoothWithinSurfaces(snapEdges(depth, color, width, height, reach(4)), width, height);
  const cleaned = person ? detachPerson(smoothed, person, hairiness, width, height, reach(PERSON_EDGE_BAND)) : smoothed;
  const threshold = splitDepth(cleaned);
  const foreground = cleaned.map((value, k) => (person?.[k] ? 1 : smooth((value - threshold + 0.06) / 0.06)));
  const subject = foreground.map(share => (share > 0.5 ? 1 : 0));
  const things = person ? subject.map((value, k) => value * (1 - person[k])) : subject;
  const background = subject.map(value => 1 - value);
  const real = geo && geoDepth(cleaned, person ?? foreground, geo, threshold);
  const z = real ? real.z : relief(cleaned, foreground, threshold);
  const [thinThing, thinBackground] = real ? [0.1, 0.15] : [0.03, 0.03];
  const [thingStep, backgroundStep] = real ? [0.2, 0.35] : [0.04, 0.04];
  const calm = (part: Float32Array, thinCap: number, stepCap: number): void => {
    capThin(z, k => part[k] === 1, width, height, reach(16), thinCap);
    softenSteps(z, k => part[k] === 1, width, height, reach(14), stepCap);
  };
  calm(things, thinThing, thingStep);
  calm(background, thinBackground, backgroundStep);
  if (real) steadyOutline(z, things, width, height, reach(PERSON_OUTLINE_BLUR));
  const volume = real && thingVolume(z, things, width, height, real.body, reach);
  let mirror: MirroredBack | null = null;
  let stretch: Float32Array | null = null;
  if (person && volume) {
    capThin(z, k => person[k] === 1, width, height, reach(16), thinThing);
    steadyOutline(z, person, width, height, reach(PERSON_OUTLINE_BLUR));
    roundPerson(z, person, width, height, reach);
    stretch = surfaceStretch(z, person, width, height, reach(BODY_RAMP.reach));
    mirror = mirroredBack(z, person);
  }
  const { ring, plate, uncovered } = backdropBehind(
    z,
    color,
    subject,
    person,
    strandShares,
    things,
    width,
    height,
    reach,
  );
  const underlap = person && volume ? bodyUnderlap(z, color, plate, person, width, height, reach) : null;
  const unmixed = unmixedColors(color, subject, uncovered, width, height);
  return {
    threshold,
    foreground,
    person,
    z,
    ring,
    plate,
    color: unmixed,
    fill: person ? fillColor(unmixed, person, width, height, reach(PERSON_FILL_BLUR)) : unmixed,
    detail: detailField(color, strandShares ?? subject, width, height),
    ...outlineMask(subject, width, height),
    occlusionDepths: outlineDepths(z, subject, width, height),
    volume,
    underlap,
    mirror,
    stretch,
    strands: strandShares && person && hairStrands(strandShares, z, color, plate, person, width, height),
    realScale: real !== null,
  };
}
