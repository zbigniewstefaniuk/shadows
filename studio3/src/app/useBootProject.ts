/* Boot: fetch the media library, load the saved (or preset) project for the last variant and start the studio. */
import { useEffect, useState } from 'react';
import { loadProject, studio } from '../store.ts';
import { VARIANTS } from '../model/project.ts';
import { BAR_END, setSongLength } from '../model/song.ts';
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

/** the song file's length (s), or null if it can't be read; the preview plays this same file */
function songLength(): Promise<number | null> {
  return new Promise(resolve => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.addEventListener('loadedmetadata', () => resolve(Number.isFinite(audio.duration) ? audio.duration : null));
    audio.addEventListener('error', () => resolve(null));
    audio.src = '/assets/track.m4a';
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
        const [media, seconds] = await Promise.all([fetchMedia(), songLength()]);
        if (cancelled) return;
        if (seconds) setSongLength(seconds); // before the editor first renders: everything reads the new end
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
