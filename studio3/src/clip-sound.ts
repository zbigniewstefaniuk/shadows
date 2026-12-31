import { CLIP_SOUND_DRIFT_S } from './constants.ts';
import type { Compiled } from './model/derive.ts';
import type { MediaItem } from './model/types.ts';
import { videoTimeAt } from './model/video-sync.ts';
import { playedSpan, videoDuration, type PlayedSpan } from './model/video-trim.ts';
import { queryClient } from './server/client.ts';
import { videoSoundQuery } from './server/sounds.ts';

interface Heard {
  readonly key: string;
  readonly buffer: AudioBuffer;
  readonly span: PlayedSpan;
  readonly videoTime: number;
}
interface Voice {
  readonly key: string;
  readonly source: AudioBufferSourceNode;
  readonly startedAt: number;
  readonly startedFrom: number;
}
interface Output {
  readonly context: AudioContext;
  readonly gain: GainNode;
}

let output: Output | null = null;
let voice: Voice | null = null;

function openOutput(): Output {
  const context = new AudioContext();
  const gain = context.createGain();
  gain.connect(context.destination);
  return { context, gain };
}

function heardAt(compiled: Compiled, media: readonly MediaItem[], t: number): Heard | null {
  const { id, subject, t0, videoLead, videoTrim } = compiled.clipAt(t);
  const item = media.find(each => each.type === 'video' && each.id === subject);
  const sound = item && queryClient.getQueryData(videoSoundQuery(item.src).queryKey);
  if (!sound) return null;
  const span = playedSpan(videoDuration(item), videoTrim);
  return { key: id, buffer: sound.buffer, span, videoTime: videoTimeAt(span, videoLead, t - t0) };
}

function start({ context, gain }: Output, { key, buffer, span, videoTime }: Heard): Voice {
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.loopStart = span.skip;
  source.loopEnd = span.skip + span.length;
  source.connect(gain);
  const startedFrom = videoTime + context.outputLatency;
  source.start(0, startedFrom);
  return { key, source, startedAt: context.currentTime, startedFrom };
}

function driftOf({ context }: Output, { startedAt, startedFrom }: Voice, { span, videoTime }: Heard): number {
  const heard = startedFrom + context.currentTime - startedAt - context.outputLatency;
  const apart = Math.abs(heard - videoTime) % span.length;
  return Math.min(apart, span.length - apart);
}

export function hushClip() {
  voice?.source.stop();
  voice = null;
}

export function hearClip(compiled: Compiled, media: readonly MediaItem[], t: number, volume: number) {
  const heard = heardAt(compiled, media, t);
  if (!heard) {
    hushClip();
    return;
  }
  output ??= openOutput();
  output.gain.gain.value = volume;
  if (voice?.key === heard.key && driftOf(output, voice, heard) < CLIP_SOUND_DRIFT_S) return;
  hushClip();
  voice = start(output, heard);
}
