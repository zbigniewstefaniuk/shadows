import { RAY_SCENE_VIDEO } from '../../../constants.ts';
import { clipShownAt } from '../../../model/layers.ts';
import { barT, DUR, tBar } from '../../../model/song.ts';
import type { Clip, MediaItem, ScenePicture } from '../../../model/types.ts';
import { fitStart, latestStart, secondsShown, type VideoPart } from '../../../model/video-part.ts';
import { startSeconds } from '../../../model/video-sync.ts';
import { videoDuration } from '../../../model/video-trim.ts';
import { seek } from '../../../runtime.ts';
import { currentProject, playState } from '../../../store.ts';
import { clipStartTime } from '../../timeline/clips/clip-menu.ts';
import { NumRow } from '../num-row.tsx';
import { MatchButtons } from './match-buttons.tsx';
import { PartPicker } from './part-picker.tsx';
import { SyncStrip } from './sync-strip.tsx';
import { VideoPartContext } from './video-part-context.ts';

const seconds = (value: number) => value.toFixed(1);

interface SceneVideoProps {
  clip: Clip;
  item: MediaItem;
  picture: ScenePicture;
  onChange: (picture: ScenePicture) => void;
}

function showClip(clip: Clip) {
  if (clipShownAt(currentProject(), tBar(playState().t)).id !== clip.id) seek(clipStartTime(clip));
}

export function SceneVideo({ clip, item, picture, onChange }: SceneVideoProps) {
  const part: VideoPart = {
    start: picture.start,
    speed: picture.speed,
    duration: videoDuration(item),
    startsAt: startSeconds(clip.start),
    endsAt: Math.min(barT(clip.end), DUR),
  };
  const playFrom = (start: number, speed = picture.speed) => {
    showClip(clip);
    onChange({ ...picture, speed, start: fitStart({ ...part, speed }, start) });
  };
  const shown = secondsShown(part);
  const missing = part.start + shown - part.duration;
  return (
    <VideoPartContext value={{ clip, item, part, playFrom }}>
      <div className="video-part">
        <div className="video-part-title">
          <span>Part of the video</span>
          <span>
            {seconds(part.start)} – {seconds(Math.min(part.duration, part.start + shown))} s of {seconds(part.duration)}{' '}
            s
          </span>
        </div>
        <PartPicker key={item.src} />
        <SyncStrip key={`${clip.id} ${item.src}`} />
        <MatchButtons />
        {missing > RAY_SCENE_VIDEO.startStep && (
          <p className="help">
            The video ends {seconds(missing / part.speed)} s before the clip, so its last picture stays. Start earlier
            or slow it down.
          </p>
        )}
      </div>
      <NumRow
        label="Starts at"
        unit="s"
        value={part.start}
        min={0}
        max={latestStart(part)}
        step={RAY_SCENE_VIDEO.startStep}
        onChange={start => playFrom(start)}
      />
      <NumRow
        label="Speed"
        unit="×"
        value={part.speed}
        min={RAY_SCENE_VIDEO.slowest}
        max={RAY_SCENE_VIDEO.fastest}
        step={RAY_SCENE_VIDEO.speedStep}
        onChange={speed => playFrom(part.start, speed)}
      />
    </VideoPartContext>
  );
}
