import { CLIP_SOUND_DRIFT_S } from './constants.ts';
import { pictureSecond, sceneVideo, subjectVideo } from './model/clip-video.ts';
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
  readonly speed: number;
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
  const clip = compiled.clipAt(t);
  const { id: key, t0, videoLead, videoTrim, rayScene } = clip;
  const subject = subjectVideo(media, clip);
  const item = subject ?? sceneVideo(media, clip);
  const sound = item && queryClient.getQueryData(videoSoundQuery(item.src).queryKey);
  if (!sound) return null;
  const { buffer } = sound;
  const picture = rayScene?.pictures.clip;
  if (!subject && picture) {
    const span = playedSpan(videoDuration(item), undefined);
    return { key, buffer, span, videoTime: pictureSecond(picture, item, t - t0), speed: picture.speed };
  }
  const span = playedSpan(videoDuration(item), videoTrim);
  return { key, buffer, span, videoTime: videoTimeAt(span, videoLead, t - t0), speed: 1 };
}

function start({ context, gain }: Output, { key, buffer, span, videoTime, speed }: Heard): Voice {
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.playbackRate.value = speed;
  source.loopStart = span.skip;
  source.loopEnd = span.skip + span.length;
  source.connect(gain);
  const startedFrom = videoTime + context.outputLatency;
  source.start(0, startedFrom);
  return { key, source, startedAt: context.currentTime, startedFrom };
}

function driftOf({ context }: Output, { startedAt, startedFrom }: Voice, { span, videoTime, speed }: Heard): number {
  const heard = startedFrom + (context.currentTime - startedAt) * speed - context.outputLatency;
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
  const voiceKey = `${heard.key} ${heard.speed}`;
  if (voice?.key === voiceKey && driftOf(output, voice, heard) < CLIP_SOUND_DRIFT_S) return;
  hushClip();
  voice = start(output, { ...heard, key: voiceKey });
}
