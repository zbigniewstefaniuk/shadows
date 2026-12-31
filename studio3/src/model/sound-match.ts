import { SOUND_MATCH, SOUND_RATE } from '../constants.ts';

const { decimate, frame, hop, bands, lowestBin, minOverlapShare } = SOUND_MATCH;
const HOP_S = (hop * decimate) / SOUND_RATE;

export interface SoundMatch {
  readonly scores: Float32Array;
  readonly firstAt: number;
}
export interface HeardPlace {
  readonly at: number;
  readonly score: number;
}

interface Onsets {
  readonly frames: number;
  readonly values: Float32Array;
}

const hann = Float64Array.from({ length: frame }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (frame - 1)));

const bandEdges = Array.from({ length: bands + 1 }, (_, i) =>
  Math.round(lowestBin * Math.pow(frame / 2 / lowestBin, i / bands)),
);

function transform(re: Float64Array, im: Float64Array) {
  const size = re.length;
  for (let i = 1, j = 0; i < size; i++) {
    let bit = size >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let length = 2; length <= size; length <<= 1) {
    const half = length >> 1;
    const angle = (-2 * Math.PI) / length;
    for (let k = 0; k < half; k++) {
      const cos = Math.cos(angle * k);
      const sin = Math.sin(angle * k);
      for (let i = k; i < size; i += length) {
        const j = i + half;
        const real = re[j] * cos - im[j] * sin;
        const imaginary = re[j] * sin + im[j] * cos;
        re[j] = re[i] - real;
        im[j] = im[i] - imaginary;
        re[i] += real;
        im[i] += imaginary;
      }
    }
  }
}

function halved(samples: Float32Array): Float32Array {
  const shorter = new Float32Array(Math.floor(samples.length / decimate));
  for (let i = 0; i < shorter.length; i++) {
    let sum = 0;
    for (let k = 0; k < decimate; k++) sum += samples[i * decimate + k];
    shorter[i] = sum / decimate;
  }
  return shorter;
}

function normalize(values: Float32Array, frames: number) {
  for (let band = 0; band < bands; band++) {
    let sum = 0;
    let squares = 0;
    for (let i = band; i < values.length; i += bands) {
      sum += values[i];
      squares += values[i] * values[i];
    }
    const mean = sum / frames;
    const spread = Math.sqrt(Math.max(0, squares / frames - mean * mean)) + 1e-6;
    for (let i = band; i < values.length; i += bands) values[i] = (values[i] - mean) / spread;
  }
}

function onsetsOf(sound: Float32Array): Onsets {
  const samples = halved(sound);
  const frames = Math.max(0, Math.floor((samples.length - frame) / hop));
  const values = new Float32Array(frames * bands);
  const before = new Float64Array(bands);
  const re = new Float64Array(frame);
  const im = new Float64Array(frame);
  for (let n = 0; n < frames; n++) {
    for (let i = 0; i < frame; i++) re[i] = samples[n * hop + i] * hann[i];
    im.fill(0);
    transform(re, im);
    for (let band = 0; band < bands; band++) {
      let energy = 1e-6;
      for (let bin = bandEdges[band]; bin < bandEdges[band + 1]; bin++) energy += re[bin] * re[bin] + im[bin] * im[bin];
      const level = Math.log(energy);
      if (n > 0) values[n * bands + band] = Math.max(0, level - before[band]);
      before[band] = level;
    }
  }
  normalize(values, frames);
  return { frames, values };
}

export function matchSound(clip: Float32Array, song: Float32Array): SoundMatch {
  const heard = onsetsOf(clip);
  const played = onsetsOf(song);
  const least = Math.ceil(heard.frames * minOverlapShare);
  const firstLag = least - heard.frames;
  const scores = new Float32Array(Math.max(0, played.frames - least - firstLag + 1));
  for (let index = 0; index < scores.length; index++) {
    const lag = firstLag + index;
    const from = Math.max(0, -lag);
    const to = Math.min(heard.frames, played.frames - lag);
    let sum = 0;
    for (let i = from * bands, j = (from + lag) * bands; i < to * bands; i++, j++)
      sum += heard.values[i] * played.values[j];
    scores[index] = sum / ((to - from) * bands);
  }
  return { scores, firstAt: firstLag * HOP_S };
}

export function bestPlace({ scores, firstAt }: SoundMatch, from = -Infinity, to = Infinity): HeardPlace | null {
  const first = Math.max(0, Math.ceil((from - firstAt) / HOP_S));
  const last = Math.min(scores.length - 1, Math.floor((to - firstAt) / HOP_S));
  let best = first;
  for (let i = first; i <= last; i++) if (scores[i] > scores[best]) best = i;
  if (last < first) return null;
  const [before, top, after] = [scores[best - 1] ?? 0, scores[best], scores[best + 1] ?? 0];
  const bend = before - 2 * top + after;
  const nudge = bend < 0 ? (before - after) / (2 * bend) : 0;
  return { at: firstAt + (best + Math.max(-0.5, Math.min(0.5, nudge))) * HOP_S, score: top };
}
