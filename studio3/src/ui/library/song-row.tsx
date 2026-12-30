import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useChangeSong } from '../../app/use-change-song.ts';
import { DUR, shortTime, SONG, type SongMap } from '../../model/song.ts';
import { songLengthQuery } from '../../server/songs.ts';

interface SongRowProps {
  song: SongMap;
  busy: boolean;
  onRemove: () => void;
}

export function SongRow({ song, busy, onRemove }: SongRowProps) {
  const change = useChangeSong();
  const { data: audioSeconds } = useQuery(songLengthQuery(song.audio));
  const isPlayed = song.id === SONG.id;
  const isSilent = audioSeconds === null;
  return (
    <div className={'li' + (isPlayed ? ' on' : '')}>
      <div className="li-main">
        <div className="nm">{song.name}</div>
        <div className="ds">
          {song.bpm} BPM · {shortTime(isPlayed ? DUR : song.duration)} · {song.sections.length} sections
        </div>
        {isSilent && <div className="ds song-silent">Its audio file is missing. Import the song again.</div>}
        <div className="song-row-actions">
          {isPlayed ? (
            <span className="song-played">In this project</span>
          ) : (
            <button
              className="tb prominent"
              disabled={busy || isSilent}
              title={`Play ${song.name} in the open project`}
              onClick={() => change.mutate(song)}
            >
              Use here
            </button>
          )}
          <Link className="tb" title={`Start a project on ${song.name}`} to="/new" search={{ song: song.id }}>
            New project
          </Link>
        </div>
      </div>
      <button
        className="li-remove"
        title={`Remove ${song.name}`}
        aria-label={`Remove ${song.name}`}
        disabled={busy}
        onClick={onRemove}
      >
        <svg viewBox="0 0 16 16" aria-hidden>
          <path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 8.5h5.6l.7-8.5M7 7v4M9 7v4" />
        </svg>
      </button>
    </div>
  );
}
