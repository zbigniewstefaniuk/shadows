import { sanitize } from '../model/project.ts';
import { BAR_END, NO_SONG, setSong } from '../model/song.ts';
import type { Project } from '../model/types.ts';
import { setPlaying } from '../runtime.ts';
import { queryClient } from '../server/client.ts';
import { mediaQuery } from '../server/media.ts';
import { fetchProject, projectsQuery } from '../server/projects.ts';
import { playedSong, type PlayedSong } from '../server/songs.ts';
import { currentProject, playState, studio } from '../store.ts';
import { addRecentProject, isNewerThanOpen, startFrom } from '../store/persistence.ts';
import { rememberedPlace } from '../store/viewMemory.ts';
import { rememberView } from './useRememberedView.ts';

export interface LoadedProject {
  id: string;
  project: Project;
  revision: string;
  song: PlayedSong | null;
  projectIds: string[];
}

export async function loadProject(id: string): Promise<LoadedProject> {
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
