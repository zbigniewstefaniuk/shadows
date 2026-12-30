import { queryOptions, useSuspenseQuery } from '@tanstack/react-query';
import { SERVER } from '../constants.ts';
import type { SongMap } from '../model/song.ts';
import { queryClient } from './client.ts';
import { request, withJson } from './request.ts';

const songUrl = (id: string) => `${SERVER.songs}/${id}`;

export const songsQuery = queryOptions({
  queryKey: ['songs'],
  queryFn: () => request<SongMap[]>(SERVER.songs),
});
export const useSongs = () => useSuspenseQuery(songsQuery).data;
const refreshSongs = () => queryClient.invalidateQueries({ queryKey: songsQuery.queryKey });

export const songLengthQuery = (audioUrl: string) =>
  queryOptions({ queryKey: ['song-length', audioUrl], queryFn: () => songLength(audioUrl), staleTime: Infinity });

function songLength(audioUrl: string): Promise<number | null> {
  return new Promise(resolve => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.addEventListener('loadedmetadata', () => resolve(Number.isFinite(audio.duration) ? audio.duration : null));
    audio.addEventListener('error', () => resolve(null));
    audio.src = audioUrl;
  });
}

export interface PlayedSong {
  map: SongMap;
  seconds: number | undefined;
}

export async function playedSong(songId: string): Promise<PlayedSong | null> {
  const songs = await queryClient.fetchQuery(songsQuery);
  const map = songs.find(song => song.id === songId);
  return map ? { map, seconds: (await queryClient.fetchQuery(songLengthQuery(map.audio))) ?? undefined } : null;
}

export async function uploadSong(file: File): Promise<SongMap> {
  const url = `${SERVER.songUpload}?name=${encodeURIComponent(file.name)}`;
  const song = await request<SongMap>(url, { method: 'POST', body: file });
  await refreshSongs();
  return song;
}

export async function saveSongMap(id: string, map: Pick<SongMap, 'bpm' | 'beatsPerBar' | 't0' | 'sections'>) {
  await request<unknown>(songUrl(id), withJson('PUT', map));
  await refreshSongs();
}

export async function detectSong(id: string) {
  await request<unknown>(`${songUrl(id)}/detect`, { method: 'POST' });
  await refreshSongs();
}

export async function removeSong(id: string) {
  queryClient.setQueryData(songsQuery.queryKey, await request<SongMap[]>(songUrl(id), { method: 'DELETE' }));
}
