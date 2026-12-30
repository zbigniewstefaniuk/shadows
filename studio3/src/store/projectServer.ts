import { ANY_REVISION, KEEPALIVE_MAX_BYTES, SERVER } from '../constants.ts';
import type { Project, ProjectMeta } from '../model/types.ts';
import { serverJson } from '../util.ts';

export interface ProjectEntry extends ProjectMeta {
  saved: number;
}
export interface ProjectList {
  projects: ProjectEntry[];
  removed: ProjectEntry[];
  imported: string[];
}
export interface StoredProject {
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
const send = (method: string, body: unknown) => ({ method, body: JSON.stringify(body) });
const revisionOf = (response: Response) => response.headers.get('ETag') ?? ANY_REVISION;

export const fetchProjects = async () => serverJson<ProjectList>(await fetch(SERVER.projects));

export async function fetchProject(id: string): Promise<StoredProject> {
  const response = await fetch(projectUrl(id));
  return { data: await serverJson<unknown>(response), revision: revisionOf(response) };
}

export const createProject = async (project: Project, sources: string[]) =>
  (await serverJson<{ id: string }>(await fetch(SERVER.projects, send('POST', { project, sources })))).id;

export const duplicateProject = async (id: string) =>
  (await serverJson<{ id: string }>(await fetch(`${projectUrl(id)}/duplicate`, { method: 'POST' }))).id;

export const renameProject = async (id: string, name: string) =>
  serverJson<ProjectList>(await fetch(projectUrl(id), send('PATCH', { name })));

export const removeProject = async (id: string) =>
  serverJson<ProjectList>(await fetch(projectUrl(id), { method: 'DELETE' }));

export const takeOutOfTrash = async (id: string) =>
  serverJson<ProjectList>(await fetch(`${projectUrl(id)}/restore`, { method: 'POST' }));

export const survivesLeaving = (project: Project) => new Blob([JSON.stringify(project)]).size <= KEEPALIVE_MAX_BYTES;

export async function saveProject(project: Project, revision: string): Promise<string> {
  const response = await fetch(projectUrl(project.meta.id), {
    ...send('PUT', project),
    headers: { 'If-Match': revision },
    keepalive: survivesLeaving(project),
  });
  await serverJson(response);
  return revisionOf(response);
}

export const fetchVersions = async (id: string) =>
  (await serverJson<{ versions: ProjectVersion[] }>(await fetch(versionsUrl(id)))).versions;

export const keepVersion = async (id: string, label: string) =>
  (await serverJson<{ versions: ProjectVersion[] }>(await fetch(versionsUrl(id), send('POST', { label })))).versions;

export const restoreVersion = async (id: string, versionId: string) =>
  serverJson(await fetch(`${versionsUrl(id)}/${versionId}/restore`, { method: 'POST' }));
