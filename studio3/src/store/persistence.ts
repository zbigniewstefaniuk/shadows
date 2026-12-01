import { AUTOSAVE_DELAY_MS, PROJECT_STORAGE_KEY, SERVER } from '../constants.ts';
import type { Project, ProjectMeta } from '../model/types.ts';
import { errMsg, serverJson } from '../util.ts';

export interface ProjectList {
  projects: ProjectMeta[];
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
