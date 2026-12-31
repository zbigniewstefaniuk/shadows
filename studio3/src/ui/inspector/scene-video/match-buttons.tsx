import { useQuery } from '@tanstack/react-query';
import { SOUND_MATCH, VIDEO_PART } from '../../../constants.ts';
import { fmt, SONG } from '../../../model/song.ts';
import { soundPlace, type SoundPlace } from '../../../model/video-part.ts';
import { soundMatchQuery } from '../../../server/sound-match.ts';
import { HearingControl } from '../../hearing-control.tsx';
import { useVideoSound } from '../../use-clip-sound.ts';
import { useVideoPart } from './video-part-context.ts';

export function MatchButtons() {
  const { item, part } = useVideoPart();
  const { sound } = useVideoSound(item);
  const { data: match } = useQuery({
    ...soundMatchQuery(item.src, SONG.audio),
    enabled: SONG.audio !== '' && Boolean(sound),
  });
  const place: SoundPlace = match ? soundPlace(match, part) : { kind: 'unheard' };
  return (
    <>
      {sound && !match && <p className="help">Listening for this sound in the song…</p>}
      {place.kind === 'here' && <SongButton start={place.start} />}
      {place.kind === 'elsewhere' && (
        <p className="help">
          This recording plays the song from {fmt(Math.max(0, place.heardAt))}, not here, so lips can’t match in this
          clip.
        </p>
      )}
      <NudgeButtons />
      {sound && (
        <div className="row">
          <div className="lab static" title="What plays in the preview. Renders always use the song.">
            Hear
          </div>
          <div className="ctl">
            <HearingControl />
          </div>
          <span />
        </div>
      )}
    </>
  );
}

function SongButton({ start }: { start: number }) {
  const { part, playFrom } = useVideoPart();
  if (part.speed === 1 && Math.abs(part.start - start) < SOUND_MATCH.inSyncS)
    return <p className="help in-sync">In sync: lips and lights follow the song.</p>;
  return (
    <div className="btnrow">
      <button
        className="pill strong"
        title="Finds this recording’s own sound in the song, so singing, lights and movement line up exactly"
        onClick={() => playFrom(start, 1)}
      >
        Match lips to the song
      </button>
    </div>
  );
}

function NudgeButtons() {
  const { part, playFrom } = useVideoPart();
  return (
    <div className="nudges" title="Minus shows an earlier part of the video, plus a later one">
      {VIDEO_PART.nudgesS.map(by => (
        <button key={by} className="pill" onClick={() => playFrom(part.start + by)}>
          {by < 0 ? '−' : '+'}
          {Math.abs(by)} s
        </button>
      ))}
    </div>
  );
}
