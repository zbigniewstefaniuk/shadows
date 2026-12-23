import { useEffect, useState } from 'react';
import { studio } from '../store.ts';
import { sanitize } from '../model/project.ts';
import { BAR_END, setSong, songSections, songSeconds, type SongMap } from '../model/song.ts';
import type { MediaItem, Project } from '../model/types.ts';
import {
  addRecentProject,
  fetchProject,
  fetchProjects,
  rememberProject,
  rememberedProjectId,
} from '../store/persistence.ts';
import { errMsg } from '../util.ts';
import { ASSETS, SERVER } from '../constants.ts';
import { importBrowserSaves } from './importSaves.ts';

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

export function songLength(src: string): Promise<number | null> {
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
        const [media, songs, stored] = await Promise.all([fetchMedia(), fetchSongs(), fetchProjects()]);
        const mediaIds = media.map(m => m.id);
        const songOf = async (songId: string) => {
          const song = songs.find(s => s.id === songId);
          return song ? { song, seconds: (await songLength(song.audio)) ?? undefined } : null;
        };
        const { names, openFirst } = await importBrowserSaves(stored, songs, mediaIds, async songId => {
          const found = await songOf(songId);
          return found && songSections(found.song, songSeconds(found.song, found.seconds));
        });
        const list = await fetchProjects();
        const remembered = rememberedProjectId();
        const id = list.projects.find(p => p.id === remembered)?.id ?? openFirst ?? list.projects[0]?.id;
        if (!id) throw new Error('the studio server has no projects');
        const p = sanitize(await fetchProject(id), mediaIds);
        if (!p) throw new Error(`${id} is not a studio project`);
        const opened = await songOf(p.meta.songId);
        if (cancelled) return;
        if (opened) setSong(opened.song, opened.seconds);
        reachSongEnd(p);
        rememberProject(id);
        addRecentProject(
          id,
          list.projects.map(entry => entry.id),
        );
        studio().init(p, media);
        studio().setStatus(names.length ? `Brought this browser's saves over as projects: ${names.join(', ')}.` : '');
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
