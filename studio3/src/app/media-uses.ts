import { queryOptions } from '@tanstack/react-query';
import { mediaIdsIn } from '../model/media-ids.ts';
import { usesOf } from '../model/media-list.ts';
import { sanitize } from '../model/project.ts';
import type { Project } from '../model/types.ts';
import { queryClient } from '../server/client.ts';
import { mediaNow } from '../server/media.ts';
import { fetchProject, projectsQuery } from '../server/projects.ts';

export interface MediaUse {
  projectId: string;
  name: string;
  clipCount: number;
}

export function countClipsUsing({ clips, layers, scene }: Project, mediaIds: readonly string[]): number {
  const uses = usesOf({ clips, layers, scenePerson: scene.scenePerson });
  return new Set(mediaIds.flatMap(id => uses.get(id) ?? [])).size;
}

async function otherProjects(openId: string): Promise<Project[]> {
  const { projects } = await queryClient.fetchQuery(projectsQuery);
  const others = projects.filter(({ id }) => id !== openId);
  const read = await Promise.all(others.map(async ({ id }) => sanitize((await fetchProject(id)).data, mediaNow())));
  return read.filter(project => project !== null);
}

async function findOtherUses(mediaIds: readonly string[], openId: string): Promise<MediaUse[]> {
  return (await otherProjects(openId))
    .map(project => ({
      projectId: project.meta.id,
      name: project.meta.name,
      clipCount: countClipsUsing(project, mediaIds),
    }))
    .filter(use => use.clipCount > 0);
}

export const usedElsewhereQuery = (openId: string) =>
  queryOptions({
    queryKey: ['media-used-elsewhere', openId],
    queryFn: async () => (await otherProjects(openId)).flatMap(project => [...mediaIdsIn(project)]),
    staleTime: 0,
  });

export const otherUsesQuery = (mediaIds: readonly string[], openId: string) =>
  queryOptions({
    queryKey: ['media-uses', mediaIds, openId],
    queryFn: () => findOtherUses(mediaIds, openId),
    staleTime: 0,
  });
