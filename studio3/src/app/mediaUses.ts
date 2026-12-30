import { usesMedia } from '../model/elements.ts';
import { sanitize } from '../model/project.ts';
import type { Clip, MediaItem } from '../model/types.ts';
import { fetchProject, fetchProjects } from '../store/projectServer.ts';

export interface MediaUse {
  projectId: string;
  name: string;
  clipCount: number;
}

export const clipsUsing = (clips: Clip[], mediaId: string) =>
  clips.filter(clip => usesMedia(clip.subject, mediaId)).length;

export async function otherProjectsUsing(mediaId: string, openId: string, media: MediaItem[]): Promise<MediaUse[]> {
  const { projects } = await fetchProjects();
  const mediaIds = media.map(item => item.id);
  const uses = await Promise.all(
    projects
      .filter(entry => entry.id !== openId)
      .map(async entry => {
        const project = sanitize((await fetchProject(entry.id)).data, mediaIds);
        return { projectId: entry.id, name: entry.name, clipCount: clipsUsing(project?.clips ?? [], mediaId) };
      }),
  );
  return uses.filter(use => use.clipCount > 0);
}
