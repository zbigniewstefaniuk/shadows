import { sanitize } from '../model/project.ts';
import { BAR_END, NO_SONG, setSong, songSeconds, type SongMap } from '../model/song.ts';
import { fitToSong, type SongFit } from '../model/song-fit.ts';
import type { Project } from '../model/types.ts';
import { runtime, setPlaying } from '../runtime.ts';
import { queryClient } from '../server/client.ts';
import { mediaQuery } from '../server/media.ts';
import { fetchProject, keepVersion, projectsQuery } from '../server/projects.ts';
import { playedSong, type PlayedSong } from '../server/songs.ts';
import { studioWasUpdated } from '../server/studio-build.ts';
import { currentProject, playState, studio } from '../store.ts';
import { addRecentProject, flushSave, isNewerThanOpen, persist, startFrom } from '../store/persistence.ts';
import { rememberedPlace } from '../store/view-memory.ts';
import { rememberView } from './use-remembered-view.ts';

const reloadPage = () =>
  new Promise<never>(() => {
    location.reload();
  });

export interface LoadedProject {
  id: string;
  project: Project;
  revision: string;
  song: PlayedSong | null;
  projectIds: string[];
}

export async function loadProject(id: string): Promise<LoadedProject> {
  if (await studioWasUpdated()) await reloadPage();
  const [media, list, stored] = await Promise.all([
    queryClient.fetchQuery(mediaQuery),
    queryClient.fetchQuery(projectsQuery),
    fetchProject(id),
  ]);
  const mediaIds = media.map(item => item.id);
  const project = sanitize(stored.data, mediaIds);
  if (!project) throw new Error(`${id} is not a studio project`);
  return {
    id,
    project,
    revision: stored.revision,
    song: await playedSong(project.meta.songId),
    projectIds: list.projects.map(entry => entry.id),
  };
}

function reachSongEnd(project: Project) {
  const last = project.clips.at(-1);
  if (last && last.end < BAR_END) last.end = BAR_END;
}

function show({ id, project, revision, song, projectIds }: LoadedProject) {
  setPlaying(false);
  setSong(song?.map ?? NO_SONG, song?.seconds);
  reachSongEnd(project);
  startFrom(id, revision);
  addRecentProject(id, projectIds);
  const place = rememberedPlace(project);
  playState().setT(place.t);
  studio().open(project, place);
}

export function enterProject(loaded: LoadedProject) {
  const isOpen = studio().project?.meta.id === loaded.id;
  if (!isOpen || isNewerThanOpen(loaded.id, loaded.revision)) show(loaded);
}

export async function reopenProject() {
  rememberView();
  show(await loadProject(currentProject().meta.id));
}

export async function changeSong({ id: songId, name }: SongMap): Promise<SongFit> {
  if (runtime.rendering) throw new Error('The movie is still rendering.');
  rememberView();
  await flushSave();
  const { id } = currentProject().meta;
  await keepVersion(id, `Before the song ${name}`);
  const [loaded, song] = await Promise.all([loadProject(id), playedSong(songId)]);
  if (!song) throw new Error(`${name} is not in the song list any more.`);
  loaded.project.meta.songId = songId;
  const fit = fitToSong(loaded.project, song.map, songSeconds(song.map, song.seconds));
  show({ ...loaded, song });
  persist(currentProject());
  await flushSave();
  return fit;
}
