import { queryOptions } from '@tanstack/react-query';
import { usesMedia } from '../model/elements.ts';
import { sanitize } from '../model/project.ts';
import type { Clip } from '../model/types.ts';
import { queryClient } from '../server/client.ts';
import { mediaNow } from '../server/media.ts';
import { fetchProject, projectsQuery } from '../server/projects.ts';

export interface MediaUse {
  projectId: string;
  name: string;
  clipCount: number;
}

export const clipsUsing = (clips: Clip[], mediaId: string) =>
  clips.filter(clip => usesMedia(clip.subject, mediaId)).length;

async function findOtherUses(mediaId: string, openId: string): Promise<MediaUse[]> {
  const { projects } = await queryClient.fetchQuery(projectsQuery);
  const mediaIds = mediaNow().map(item => item.id);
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

export const otherUsesQuery = (mediaId: string, openId: string) =>
  queryOptions({
    queryKey: ['media-uses', mediaId, openId],
    queryFn: () => findOtherUses(mediaId, openId),
    staleTime: 0,
  });
