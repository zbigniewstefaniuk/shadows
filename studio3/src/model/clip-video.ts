import { clamp } from './song.ts';
import type { Clip, MediaItem, ScenePicture } from './types.ts';
import { videoStartOf, videoTimeAt } from './video-sync.ts';
import { playedSpan, videoDuration } from './video-trim.ts';

type Shown = Pick<Clip, 'subject' | 'rayScene'>;

export interface ClipVideo {
  readonly item: MediaItem;
  readonly secondAt: (secondsIntoClip: number) => number;
}

const videoIn = (media: readonly MediaItem[], wanted: string | undefined) =>
  media.find(({ id, type }) => type === 'video' && id === wanted);

export const subjectVideo = (media: readonly MediaItem[], { subject }: Shown) => videoIn(media, subject);

export const sceneVideo = (media: readonly MediaItem[], { rayScene }: Shown) =>
  videoIn(media, rayScene?.pictures.clip?.media);

export const pictureSecond = ({ start, speed }: ScenePicture, item: MediaItem, secondsIntoClip: number) =>
  clamp(start + secondsIntoClip * speed, 0, videoDuration(item));

export function clipVideoOf(media: readonly MediaItem[], clips: readonly Clip[], index: number): ClipVideo | null {
  const clip = clips[index];
  const subject = subjectVideo(media, clip);
  if (subject) {
    const { lead, trim } = videoStartOf(clips, index);
    const span = playedSpan(videoDuration(subject), trim);
    return { item: subject, secondAt: seconds => videoTimeAt(span, lead, seconds) };
  }
  const item = sceneVideo(media, clip);
  const picture = clip.rayScene?.pictures.clip;
  return item && picture ? { item, secondAt: seconds => pictureSecond(picture, item, seconds) } : null;
}

export function slidVideo(
  media: readonly MediaItem[],
  clips: readonly Clip[],
  index: number,
  seconds: number,
): Partial<Clip> {
  const clip = clips[index];
  const { rayScene } = clip;
  const picture = rayScene?.pictures.clip;
  if (subjectVideo(media, clip) || !rayScene || !picture)
    return { videoLead: videoStartOf(clips, index).lead - seconds };
  const start = Math.max(0, picture.start - seconds * picture.speed);
  return { rayScene: { ...rayScene, pictures: { ...rayScene.pictures, clip: { ...picture, start } } } };
}
