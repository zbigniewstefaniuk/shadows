import { queryOptions, useSuspenseQuery } from '@tanstack/react-query';
import { ANY_REVISION, KEEPALIVE_MAX_BYTES, SERVER } from '../constants.ts';
import type { Project, ProjectMeta } from '../model/types.ts';
import { queryClient } from './client.ts';
import { request, send, withJson } from './request.ts';

export interface ProjectEntry extends ProjectMeta {
  saved: number;
}
export interface ProjectList {
  projects: ProjectEntry[];
  removed: ProjectEntry[];
  imported: string[];
}
interface StoredProject {
  data: unknown;
  revision: string;
}
export interface ProjectVersion {
  id: string;
  saved: number;
  label: string;
  clips: number;
}

const projectUrl = (id: string) => `${SERVER.projects}/${encodeURIComponent(id)}`;
const versionsUrl = (id: string) => `${projectUrl(id)}/versions`;
const revisionOf = (response: Response) => response.headers.get('ETag') ?? ANY_REVISION;

export const projectsQuery = queryOptions({
  queryKey: ['projects'],
  queryFn: () => request<ProjectList>(SERVER.projects),
});
export const useProjects = () => useSuspenseQuery(projectsQuery).data;
export const showProjectList = (list: ProjectList) => queryClient.setQueryData(projectsQuery.queryKey, list);
export const refreshProjectList = () => queryClient.invalidateQueries({ queryKey: projectsQuery.queryKey });

export async function fetchProject(id: string): Promise<StoredProject> {
  const response = await send(projectUrl(id));
  return { data: await response.json(), revision: revisionOf(response) };
}

export const createProject = async (project: Project, sources: string[]) =>
  (await request<{ id: string }>(SERVER.projects, withJson('POST', { project, sources }))).id;

export const duplicateProject = async (id: string) =>
  (await request<{ id: string }>(`${projectUrl(id)}/duplicate`, { method: 'POST' })).id;

export const renameProject = (id: string, name: string) =>
  request<ProjectList>(projectUrl(id), withJson('PATCH', { name }));

export const removeProject = (id: string) => request<ProjectList>(projectUrl(id), { method: 'DELETE' });

export const takeOutOfTrash = (id: string) => request<ProjectList>(`${projectUrl(id)}/restore`, { method: 'POST' });

export const survivesLeaving = (project: Project) => new Blob([JSON.stringify(project)]).size <= KEEPALIVE_MAX_BYTES;

export const saveProject = async (project: Project, revision: string): Promise<string> => {
  const response = await send(projectUrl(project.meta.id), {
    ...withJson('PUT', project),
    headers: { 'If-Match': revision },
    keepalive: survivesLeaving(project),
  });
  await response.arrayBuffer();
  return revisionOf(response);
};

export const versionsQuery = (id: string) =>
  queryOptions({
    queryKey: ['versions', id],
    queryFn: async () => (await request<{ versions: ProjectVersion[] }>(versionsUrl(id))).versions,
    staleTime: 0,
  });

export const keepVersion = async (id: string, label: string) =>
  (await request<{ versions: ProjectVersion[] }>(versionsUrl(id), withJson('POST', { label }))).versions;

export const restoreVersion = (id: string, versionId: string) =>
  request<unknown>(`${versionsUrl(id)}/${versionId}/restore`, { method: 'POST' });
