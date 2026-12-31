import { queryOptions } from '@tanstack/react-query';
import { usesMedia } from '../model/elements.ts';
import { allClips } from '../model/layers.ts';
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

export const clipsUsing = (clips: Clip[], mediaIds: readonly string[]) =>
  clips.filter(
    ({ subject, rayScene }) =>
      usesMedia(subject, mediaIds) ||
      Object.values(rayScene?.pictures ?? {}).some(({ media }) => mediaIds.includes(media)),
  ).length;

async function findOtherUses(mediaIds: readonly string[], openId: string): Promise<MediaUse[]> {
  const { projects } = await queryClient.fetchQuery(projectsQuery);
  const known = mediaNow().map(item => item.id);
  const uses = await Promise.all(
    projects
      .filter(entry => entry.id !== openId)
      .map(async entry => {
        const project = sanitize((await fetchProject(entry.id)).data, known);
        return {
          projectId: entry.id,
          name: entry.name,
          clipCount: clipsUsing(project ? allClips(project) : [], mediaIds),
        };
      }),
  );
  return uses.filter(use => use.clipCount > 0);
}

export const otherUsesQuery = (mediaIds: readonly string[], openId: string) =>
  queryOptions({
    queryKey: ['media-uses', mediaIds, openId],
    queryFn: () => findOtherUses(mediaIds, openId),
    staleTime: 0,
  });
