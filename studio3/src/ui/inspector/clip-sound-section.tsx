import { useQuery } from '@tanstack/react-query';
import { CLIP_SOUND_NUDGES_MS, SOUND_MATCH } from '../../constants.ts';
import { laneOf, layerOf } from '../../model/layers.ts';
import { bestPlace, type HeardPlace } from '../../model/sound-match.ts';
import { barT, fmt, SONG } from '../../model/song.ts';
import type { Clip, MediaItem } from '../../model/types.ts';
import { startSeconds, videoStartOf } from '../../model/video-sync.ts';
import { playedSpan, videoDuration } from '../../model/video-trim.ts';
import { seek } from '../../runtime.ts';
import { soundMatchQuery } from '../../server/sound-match.ts';
import { currentProject, studio, useProject } from '../../store.ts';
import { signedMs } from '../controls/number-format.ts';
import { Section } from '../controls/section.tsx';
import { HearingControl } from '../hearing-control.tsx';
import { useVideoSound } from '../use-clip-sound.ts';

interface Timing {
  readonly startsAt: number;
  readonly endsAt: number;
  readonly skip: number;
  readonly length: number;
  readonly lead: number;
}

const apartText = (seconds: number) => (Math.abs(seconds) < 1 ? signedMs(seconds) : `${seconds.toFixed(1)} s`);
const nearestLoop = (apart: number, length: number) => apart - length * Math.round(apart / length);

function useTiming(clip: Clip, item: MediaItem): Timing {
  const lane = useProject(p => laneOf(p, clip.id));
  const { lead, trim } = videoStartOf(
    lane,
    lane.findIndex(({ id }) => id === clip.id),
  );
  const { skip, length } = playedSpan(videoDuration(item), trim);
  return { startsAt: startSeconds(clip.start), endsAt: barT(clip.end), skip, length, lead };
}

const slideTo = (id: string, videoLead: number) => studio().setClip(id, { videoLead }, `slide-${id}`);

export function ClipSoundSection({ clip, item }: { clip: Clip; item: MediaItem }) {
  const { sound, state } = useVideoSound(clip);
  return (
    <Section title="Sound" remember="clip-sound">
      {state === 'pending' && <p className="help">Reading the video’s sound…</p>}
      {state === 'error' && <p className="help">The video’s sound could not be read.</p>}
      {sound === null && <p className="help">This video has no sound, so there is nothing to match with the song.</p>}
      {sound && (
        <>
          <div className="row">
            <div className="lab static" title="What plays in the preview. Renders always use the song.">
              Hear
            </div>
            <div className="ctl">
              <HearingControl />
            </div>
            <span />
          </div>
          <MatchTools clip={clip} item={item} />
          <SlideButtons clip={clip} item={item} />
        </>
      )}
    </Section>
  );
}

function SlideButtons({ clip, item }: { clip: Clip; item: MediaItem }) {
  const { lead } = useTiming(clip, item);
  return (
    <div className="row">
      <div className="lab static" title="Slides the video under its clip; the clip itself stays where it is">
        Slide video, ms
      </div>
      <div className="ctl slide-buttons">
        {CLIP_SOUND_NUDGES_MS.map(ms => (
          <button key={ms} className="pill" onClick={() => slideTo(clip.id, lead - ms / 1000)}>
            {signedMs(ms / 1000).replace(' ms', '')}
          </button>
        ))}
      </div>
      <span />
    </div>
  );
}

function MatchTools({ clip, item }: { clip: Clip; item: MediaItem }) {
  const { data: match, isError } = useQuery(soundMatchQuery(item.src, SONG.audio));
  const { startsAt, endsAt, skip, length, lead } = useTiming(clip, item);
  if (isError) return <p className="help">Comparing it with the song failed.</p>;
  if (!match) return <p className="help">Listening for this sound in the song…</p>;
  const best = bestPlace(match);
  if (!best || best.score < SOUND_MATCH.heardScore)
    return (
      <p className="help">
        This sound was not found in the song. Slide the amber strip on the clip until its peaks line up with the blue
        song.
      </p>
    );
  const together = Math.min(length, endsAt - startsAt) * SOUND_MATCH.minOverlapShare;
  const here = bestPlace(match, startsAt - skip - length + together, endsAt - skip - together);
  const fitsHere = here !== null && here.score >= best.score * SOUND_MATCH.goodHereShare;
  const target = fitsHere ? here : best;
  const apart = nearestLoop(startsAt - skip - lead - target.at, length);
  if (Math.abs(apart) < SOUND_MATCH.inSyncS)
    return <p className="help in-sync">In sync: this sound and the song line up.</p>;
  return fitsHere ? (
    <MatchHere apart={apart} onMatch={() => slideTo(clip.id, startsAt - skip - here.at)} />
  ) : (
    <MatchElsewhere clip={clip} place={best} skip={skip} />
  );
}

function MatchHere({ apart, onMatch }: { apart: number; onMatch: () => void }) {
  return (
    <div className="match">
      <p className="help">
        The video plays {apartText(Math.abs(apart)).replace('+', '')} too {apart > 0 ? 'late' : 'early'} for the song
        here.
      </p>
      <button className="pill strong" onClick={onMatch}>
        Match to the song
      </button>
    </div>
  );
}

function MatchElsewhere({ clip, place, skip }: { clip: Clip; place: HeardPlace; skip: number }) {
  const soundAt = place.at + skip;
  const onLayer = useProject(p => layerOf(p, clip.id) !== undefined);
  const move = () => {
    studio().playInSong(clip.id, soundAt);
    const moved = layerOf(currentProject(), clip.id)?.clips.find(({ id }) => id === clip.id);
    if (moved) seek(barT(moved.start));
  };
  return (
    <div className="match">
      <p className="help">This sound is in the song at {fmt(Math.max(0, soundAt))}, not under this clip.</p>
      <button className="pill strong" onClick={move}>
        {onLayer ? 'Move the clip there' : 'Move there on a layer'}
      </button>
    </div>
  );
}
