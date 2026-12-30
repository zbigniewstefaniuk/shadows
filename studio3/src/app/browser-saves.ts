import { queryOptions, useSuspenseQuery } from '@tanstack/react-query';
import { songSections, songSeconds } from '../model/song.ts';
import { queryClient } from '../server/client.ts';
import { mediaQuery } from '../server/media.ts';
import { projectsQuery, refreshProjectList } from '../server/projects.ts';
import { playedSong, songsQuery } from '../server/songs.ts';
import { errMsg } from '../util.ts';

type BroughtOver = { state: 'done'; names: string[] } | { state: 'failed'; reason: string };

async function sectionsOf(songId: string) {
  const song = await playedSong(songId);
  return song && songSections(song.map, songSeconds(song.map, song.seconds));
}

async function bringOver(): Promise<string[]> {
  const [{ importBrowserSaves }, media, songs, list] = await Promise.all([
    import('./import-saves.ts'),
    queryClient.fetchQuery(mediaQuery),
    queryClient.fetchQuery(songsQuery),
    queryClient.fetchQuery(projectsQuery),
  ]);
  const mediaIds = media.map(item => item.id);
  return importBrowserSaves(list, songs, mediaIds, sectionsOf);
}

export const browserSavesQuery = queryOptions({
  queryKey: ['browser-saves'],
  queryFn: async () => {
    const result = await bringOver().then(
      (names): BroughtOver => ({ state: 'done', names }),
      (e: unknown): BroughtOver => ({ state: 'failed', reason: errMsg(e) }),
    );
    await refreshProjectList();
    return result;
  },
  staleTime: Infinity,
  gcTime: Infinity,
});

export const useBroughtOverSaves = () => useSuspenseQuery(browserSavesQuery).data;
