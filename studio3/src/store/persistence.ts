import {
  AUTOSAVE_DELAY_MS,
  PROJECT_STORAGE_KEY,
  RECENT_PROJECTS_KEY,
  RECENT_PROJECTS_MAX,
  SERVER,
  SESSION_STARTED_KEY,
} from '../constants.ts';
import type { Project, ProjectMeta } from '../model/types.ts';
import { errMsg, serverJson } from '../util.ts';

export interface ProjectEntry extends ProjectMeta {
  saved?: number;
}
export interface ProjectList {
  projects: ProjectEntry[];
  imported: string[];
}

const projectUrl = (id: string) => `${SERVER.projects}/${encodeURIComponent(id)}`;
const send = (method: string, body: unknown) => ({ method, body: JSON.stringify(body) });

export const fetchProjects = async () => serverJson<ProjectList>(await fetch(SERVER.projects));
export const fetchProject = async (id: string) => serverJson<unknown>(await fetch(projectUrl(id)));
export const createProject = async (project: Project, sources: string[]) =>
  (await serverJson<{ id: string }>(await fetch(SERVER.projects, send('POST', { project, sources })))).id;
export const duplicateProject = async (id: string) =>
  (await serverJson<{ id: string }>(await fetch(`${projectUrl(id)}/duplicate`, { method: 'POST' }))).id;
export const renameProject = async (id: string, name: string) =>
  serverJson<ProjectList>(await fetch(projectUrl(id), send('PATCH', { name })));
export const removeProject = async (id: string) =>
  serverJson<ProjectList>(await fetch(projectUrl(id), { method: 'DELETE' }));
const saveProject = async (p: Project) => {
  await serverJson(await fetch(projectUrl(p.meta.id), send('PUT', p)));
};

export const rememberedProjectId = () => localStorage.getItem(PROJECT_STORAGE_KEY);
export const rememberProject = (id: string) => localStorage.setItem(PROJECT_STORAGE_KEY, id);

export const firstLoadOfSession = sessionStorage.getItem(SESSION_STARTED_KEY) === null;
sessionStorage.setItem(SESSION_STARTED_KEY, '1');

export function recentProjectIds(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(RECENT_PROJECTS_KEY) ?? '[]');
    return Array.isArray(stored) ? stored.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}
export function storeRecentProjects(ids: string[]): string[] {
  const kept = ids.slice(0, RECENT_PROJECTS_MAX);
  localStorage.setItem(RECENT_PROJECTS_KEY, JSON.stringify(kept));
  return kept;
}
export const addRecentProject = (id: string, existing: string[]) =>
  storeRecentProjects([id, ...recentProjectIds().filter(other => other !== id && existing.includes(other))]);

let pending: Project | null = null;
let saveTimer = 0;
let saving: Promise<void> = Promise.resolve();

export function flushSave(): Promise<void> {
  window.clearTimeout(saveTimer);
  const project = pending;
  pending = null;
  if (project)
    saving = saving
      .catch(() => undefined)
      .then(() => saveProject(project))
      .catch((e: unknown) => {
        pending ??= project;
        throw e;
      });
  return saving;
}

let lastSaveFailed = false;
export const persist = (p: Project, showSaveError: (message: string) => void) => {
  pending = p;
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(
    () =>
      flushSave().then(
        () => {
          if (lastSaveFailed) showSaveError('');
          lastSaveFailed = false;
        },
        (e: unknown) => {
          lastSaveFailed = true;
          showSaveError(`Not saved to the studio server (${errMsg(e)}). The next change tries again.`);
        },
      ),
    AUTOSAVE_DELAY_MS,
  );
};

export async function reloadStudio() {
  await flushSave();
  location.reload();
}

export async function openProject(id: string) {
  await flushSave();
  rememberProject(id);
  location.reload();
}
