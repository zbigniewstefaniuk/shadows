import { clamp, smooth } from '../model/song.ts';
import { type TargetData } from '../engine/engine.ts';
import {
  BACKGROUND_DENSITY,
  BODY_UNDERLAP_DENSITY,
  BODY_EXTRA_WEIGHT,
  BODY_RAMP_WEIGHT,
  BODY_UNDERLAP_WEIGHT,
  BODY_WEIGHT,
  BASE_SIZE,
  DEPTH_LAYERS_TUNED_HEIGHT,
  DEPTH_REFERENCE_DISTANCE,
  DETAIL_DENSITY,
  FEATURE_DENSITY,
  GEO_SUBJECT_Z,
  MARGIN_DENSITY,
  MARGIN_FADE_START,
  MAX_LAYER_SIZE,
  MEASURED_THICKNESS_SHARE,
  MIRROR_LIGHT,
  MIRROR_PICK_SEED,
  MAX_PARTICLE_SIZE,
  MAX_PARTICLES,
  PLATE_PICK_SEED,
  PORTRAIT_GRID_HEIGHT,
  PORTRAIT_GRID_WIDTH,
  PORTRAIT_OVERSCAN,
  STRAND_PICK_SEED,
  VOLUME_DENSITY,
} from '../constants.ts';
import type { FrameGeo } from './depth-cleanup.ts';
import { depthLayers } from './depth-layers.ts';
import { coverDepth, coverMap, GREEN_SHARE, type LoadedDepth, RED_SHARE } from './photo-files.ts';
import { buildInverseCdf, coverPixels, hash01, newTarget, sampleInverseCdf, setParticle } from './sampling.ts';

const mirrorIndex = (q: number, size: number): number => {
  const wrapped = ((q % (2 * size)) + 2 * size) % (2 * size);
  return wrapped < size ? wrapped : 2 * size - 1 - wrapped;
};

const marginFade = (depthIntoMargin: number): number =>
  smooth((depthIntoMargin - MARGIN_FADE_START) / (1 - MARGIN_FADE_START));

const luminance = (r: number, g: number, b: number): number =>
  0.2126 * (r / 255) ** 2.2 + 0.7152 * (g / 255) ** 2.2 + 0.0722 * (b / 255) ** 2.2;

const median = (values: number[]): number => {
  values.sort((p, q) => p - q);
  return values.length ? values[values.length >> 1] : 0;
};

function frameGeo(depth: LoadedDepth): FrameGeo | null {
  if (!depth.geo) return null;
  const coverScale = Math.max(PORTRAIT_GRID_WIDTH / depth.bitmap.width, PORTRAIT_GRID_HEIGHT / depth.bitmap.height);
  return { ...depth.geo, halfHeightTan: PORTRAIT_GRID_HEIGHT / 2 / coverScale / depth.geo.focalPixels };
}

export function portrait(image: ImageBitmap, depth: LoadedDepth, focusX?: number, focusY?: number): TargetData {
  const width = PORTRAIT_GRID_WIDTH;
  const height = PORTRAIT_GRID_HEIGHT;
  const count = width * height;
  const { person, labels } = depth;
  const features = labels && coverMap(labels, GREEN_SHARE, width, height, focusX, focusY);
  const layers = depthLayers(
    coverPixels(image, width, height, focusX, focusY),
    coverDepth(depth, width, height, focusX, focusY),
    width,
    height,
    frameGeo(depth),
    height / DEPTH_LAYERS_TUNED_HEIGHT,
    person && {
      matte: coverMap(person, RED_SHARE, width, height, focusX, focusY),
      hair: labels && coverMap(labels, RED_SHARE, width, height, focusX, focusY),
    },
  );
  const target = newTarget();
  const marginX = Math.round(PORTRAIT_OVERSCAN * width);
  const marginY = Math.round(PORTRAIT_OVERSCAN * height);
  const extendedWidth = width + 2 * marginX;
  const extendedHeight = height + 2 * marginY;
  const volumeShare = (k: number): number =>
    layers.volume && layers.volume[k] > 0 ? VOLUME_DENSITY * smooth(layers.volume[k] / 0.12) : 0;
  const featureShare = (k: number): number => (features ? FEATURE_DENSITY * features[k] : 0);
  const detailShare = (k: number): number => DETAIL_DENSITY * layers.detail[k] + featureShare(k);
  const seenShare = (k: number): number => layers.foreground[k] + detailShare(k);
  const onRamp = (k: number): boolean => layers.stretch?.[k] === 0;
  const { mirror, underlap } = layers;
  const surfaceShare = (k: number): number => Math.max(1, layers.stretch?.[k] ?? 1);
  const copiesAt = (k: number): number => (mirror && !onRamp(k) ? surfaceShare(k) * (1 + mirror.share[k]) : 1);
  const underlapShare = (k: number): number => (underlap ? BODY_UNDERLAP_DENSITY * underlap.share[k] : 0);
  const density = new Float32Array(extendedWidth * extendedHeight);
  let total = 0;
  for (let ye = 0; ye < extendedHeight; ye++)
    for (let xe = 0; xe < extendedWidth; xe++) {
      const x = xe - marginX;
      const y = ye - marginY;
      const k = y * width + x;
      const value =
        x >= 0 && x < width && y >= 0 && y < height
          ? BACKGROUND_DENSITY + volumeShare(k) + underlapShare(k) + seenShare(k) * copiesAt(k)
          : MARGIN_DENSITY;
      density[ye * extendedWidth + xe] = value;
      total += value;
    }
  const cdf = buildInverseCdf(density, extendedWidth, extendedHeight);
  const mean = total / count;
  const layerSize = (share: number) => Math.min(MAX_LAYER_SIZE, Math.round(BASE_SIZE * Math.sqrt(mean / share)));
  const sizeAt = (share: number, z: number) =>
    layers.realScale
      ? Math.min(
          MAX_PARTICLE_SIZE,
          Math.round(
            layerSize(share) *
              clamp((DEPTH_REFERENCE_DISTANCE - z) / (DEPTH_REFERENCE_DISTANCE - GEO_SUBJECT_Z), 0.6, 1.9),
          ),
        )
      : layerSize(share);
  let lightSum = 0;
  let lightCount = 0;
  const focusXs: number[] = [];
  const focusYs: number[] = [];
  const focusZs: number[] = [];
  const plate = layers.plate;
  for (let i = 0; i < MAX_PARTICLES; i++) {
    const sample = sampleInverseCdf(cdf, i);
    const u = (sample.column - marginX + sample.fractionX) / width;
    const v = (sample.row - marginY + sample.fractionY) / height;
    const x = sample.column - marginX;
    const y = sample.row - marginY;
    if (x < 0 || x >= width || y < 0 || y >= height) {
      const k = mirrorIndex(y, height) * width + mirrorIndex(x, width);
      const z = plate[4 * k + 3];
      const rayScale = (DEPTH_REFERENCE_DISTANCE - z) / DEPTH_REFERENCE_DISTANCE;
      const fade =
        (1 - marginFade(x < 0 ? -x / marginX : x >= width ? (x - width + 1) / marginX : 0)) *
        (1 - marginFade(y < 0 ? -y / marginY : y >= height ? (y - height + 1) / marginY : 0));
      setParticle(target, i, {
        x: (u * 2 - 1) * 0.75 * rayScale,
        y: (1 - 2 * v) * rayScale,
        z,
        w: 0.25,
        r: plate[4 * k] * fade,
        g: plate[4 * k + 1] * fade,
        b: plate[4 * k + 2] * fade,
        size: sizeAt(MARGIN_DENSITY, z),
      });
      continue;
    }
    const k = y * width + x;
    const front = layers.foreground[k];
    const volume = volumeShare(k);
    const seen = seenShare(k);
    const behind = underlapShare(k);
    const copies = copiesAt(k);
    const here = BACKGROUND_DENSITY + volume + behind + seen * copies;
    const strandShare = layers.strands?.share[k] ?? front;
    const inFringe = layers.strands !== null && strandShare > 0 && strandShare < 1;
    const onStrand = inFringe && hash01(i * STRAND_PICK_SEED + 3.1) < strandShare;
    const strand = onStrand ? layers.strands : null;
    const pick = hash01(i * PLATE_PICK_SEED + 11.3) * here;
    const onPlate = front > 0.5 && !onStrand && (inFringe || pick < BACKGROUND_DENSITY);
    const hidden = !onPlate && !strand && behind > 0 && pick < BACKGROUND_DENSITY + behind ? underlap : null;
    const inVolume = !onPlate && !strand && !hidden && volume > 0 && pick < BACKGROUND_DENSITY + behind + volume;
    const copy = !onPlate && !strand && !hidden ? hash01(i * MIRROR_PICK_SEED + 7.7) * copies : 0;
    const onExtra = copy > 1;
    const onMirror = copy > surfaceShare(k);
    const usePlate = onPlate || (!hidden && !strand && layers.ring[k] === 1);
    const source = usePlate ? plate : (strand?.color ?? hidden?.color ?? (inVolume ? layers.fill : layers.color));
    const sourceIndex = usePlate ? 4 * k : 3 * k;
    const depthIntoBody = inVolume ? hash01(i * 1.618 + 4.2) : 0;
    const facingWeight = onRamp(k) ? BODY_RAMP_WEIGHT : BODY_WEIGHT;
    const bodyWeight = onExtra ? BODY_EXTRA_WEIGHT : facingWeight;
    const frontWeight = layers.person?.[k] ? bodyWeight : strand ? 1 : 0.25 + 0.75 * front;
    const shade = onMirror ? MIRROR_LIGHT : 1 - 0.15 * depthIntoBody;
    const z = onPlate
      ? plate[4 * k + 3]
      : (strand?.z[k] ??
        hidden?.z[k] ??
        layers.z[k] - depthIntoBody * (inVolume && layers.volume ? layers.volume[k] : 0));
    const rayScale = (DEPTH_REFERENCE_DISTANCE - z) / DEPTH_REFERENCE_DISTANCE;
    const r = source[sourceIndex];
    const g = source[sourceIndex + 1];
    const b = source[sourceIndex + 2];
    setParticle(target, i, {
      x: (u * 2 - 1) * 0.75 * rayScale,
      y: (1 - 2 * v) * rayScale,
      z: onMirror && mirror ? 2 * mirror.plane - z : z,
      w: onPlate ? 0.25 : hidden ? BODY_UNDERLAP_WEIGHT : frontWeight,
      r: r * shade,
      g: g * shade,
      b: b * shade,
      size: sizeAt(
        inFringe
          ? here
          : onPlate
            ? BACKGROUND_DENSITY
            : hidden
              ? BODY_UNDERLAP_DENSITY
              : inVolume
                ? volume
                : front > 0.5
                  ? seen * (onMirror && mirror ? mirror.share[k] : 1)
                  : BACKGROUND_DENSITY + seen,
        z,
      ),
    });
    if (front > 0.5 && !onPlate && !hidden && !inVolume && !onExtra && i % 7 === 0) {
      lightSum += luminance(r, g, b);
      lightCount++;
      if (i % 49 === 0) {
        focusXs.push(target.pos[4 * i]);
        focusYs.push(target.pos[4 * i + 1]);
        focusZs.push(z);
      }
    }
  }
  if (focusZs.length > 50) target.fp = [median(focusXs), median(focusYs), median(focusZs)];
  target.gain = clamp(0.2 / Math.max(0.02, lightSum / Math.max(1, lightCount)), 0.55, 2.4);
  target.mask = layers.mask;
  target.maskW = layers.maskWidth;
  target.maskH = layers.maskHeight;
  target.zs = layers.occlusionDepths;
  if (layers.realScale) target.thicknessShare = MEASURED_THICKNESS_SHARE;
  return target;
}
