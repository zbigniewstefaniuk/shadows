import { useEffect, useState } from 'react';
import { loadProject, rememberedSong, studio } from '../store.ts';
import { VARIANTS } from '../model/project.ts';
import { BAR_END, setSong, type SongMap } from '../model/song.ts';
import type { MediaItem, Project, Variant } from '../model/types.ts';
import { errMsg } from '../util.ts';
import { ASSETS, SERVER, VARIANT_STORAGE_KEY } from '../constants.ts';

const isVariant = (v: string | null): v is Variant => v != null && v in VARIANTS;

async function fetchMedia(): Promise<MediaItem[]> {
  const bundled = () => fetch(ASSETS.mediaLibrary).then(f => f.json());
  return (await fetch(SERVER.media)
    .then(res => (res.ok ? res.json() : bundled()))
    .catch(bundled)) as MediaItem[];
}

export async function fetchSongs(): Promise<SongMap[]> {
  try {
    const res = await fetch(SERVER.songs);
    return res.ok ? ((await res.json()) as SongMap[]) : [];
  } catch {
    return [];
  }
}

function songLength(src: string): Promise<number | null> {
  return new Promise(resolve => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.addEventListener('loadedmetadata', () => resolve(Number.isFinite(audio.duration) ? audio.duration : null));
    audio.addEventListener('error', () => resolve(null));
    audio.src = src;
  });
}

function reachSongEnd(p: Project) {
  const last = p.clips[p.clips.length - 1];
  if (last && last.end < BAR_END) last.end = BAR_END;
}

export function useBootProject(): string {
  const [message, setMessage] = useState('Loading media…');
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [media, songs] = await Promise.all([fetchMedia(), fetchSongs()]);
        const wanted = rememberedSong();
        const song = songs.find(s => s.id === wanted);
        const seconds = song ? await songLength(song.audio) : null;
        if (cancelled) return;
        if (song) setSong(song, seconds ?? undefined);
        const v = localStorage.getItem(VARIANT_STORAGE_KEY);
        const { p, from } = loadProject(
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
