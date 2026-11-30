/* Boot: fetch the media library and the song library, load the last song's map into the grid, then the saved (or preset)
   project for that song and the last variant, and start the studio. */
import { useEffect, useState } from 'react';
import { loadProject, rememberedSong, studio } from '../store.ts';
import { VARIANTS } from '../model/project.ts';
import { BAR_END, WYHI_SONG, setSong, type SongMap } from '../model/song.ts';
import type { MediaItem, Project, Variant } from '../model/types.ts';
import { errMsg } from '../util.ts';

const isVariant = (v: string | null): v is Variant => v != null && v in VARIANTS;

/** the media list from the studio server, or the copy baked into the assets when there is no server */
async function fetchMedia(): Promise<MediaItem[]> {
  const bundled = () => fetch('/assets/media.json').then(f => f.json());
  return (await fetch('/api/media')
    .then(res => (res.ok ? res.json() : bundled()))
    .catch(bundled)) as MediaItem[];
}

/** the songs the studio server knows (tools/song_analyse.py maps), or just the film's own song without a server */
export async function fetchSongs(): Promise<SongMap[]> {
  try {
    const res = await fetch('/api/songs');
    if (!res.ok) return [WYHI_SONG];
    const list = (await res.json()) as SongMap[];
    return list.length ? list : [WYHI_SONG];
  } catch {
    return [WYHI_SONG];
  }
}

/** a song file's length (s), or null if it can't be read; the preview plays this same file */
function songLength(src: string): Promise<number | null> {
  return new Promise(resolve => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.addEventListener('loadedmetadata', () => resolve(Number.isFinite(audio.duration) ? audio.duration : null));
    audio.addEventListener('error', () => resolve(null));
    audio.src = src;
  });
}

/** a longer song (tools/song_edit.py): the last clip runs to the new end, as it already does on screen */
function reachSongEnd(p: Project) {
  const last = p.clips[p.clips.length - 1];
  if (last && last.end < BAR_END) last.end = BAR_END;
}

/** starts the studio once; returns the message to show until the project is loaded ('' once it is) */
export function useBootProject(): string {
  const [message, setMessage] = useState('Loading media…');
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [media, songs] = await Promise.all([fetchMedia(), fetchSongs()]),
          wanted = rememberedSong(),
          song = songs.find(s => s.id === wanted) ?? songs.find(s => s.id === WYHI_SONG.id) ?? songs[0],
          seconds = await songLength(song.audio);
        if (cancelled) return;
        setSong(song, seconds ?? undefined); // before the editor first renders: everything reads the song's grid
        const v = localStorage.getItem('wyhi-studio3-variant'),
          { p, from } = loadProject(
            isVariant(v) ? v : 'wyhi',
            media.map(m => m.id),
          );
        reachSongEnd(p);
        studio().init(p, media);
        studio().setStatus(
          from === 'v2' ? 'Brought your studio v2 edit over (its Speed column is now the Wind track).' : '',
        );
        setMessage('');
      } catch (e) {
        if (!cancelled) setMessage('Could not start: ' + errMsg(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return message;
}
