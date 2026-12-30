import {
  ANY_REVISION,
  AUTOSAVE_DELAY_MS,
  PROJECT_STORAGE_KEY,
  RECENT_PROJECTS_KEY,
  RECENT_PROJECTS_MAX,
  SAVE_RETRY_MS,
  SESSION_STARTED_KEY,
  STALE_REVISION_STATUS,
} from '../constants.ts';
import type { Project } from '../model/types.ts';
import { errMsg, ServerError } from '../util.ts';
import { fetchProject, saveProject, survivesLeaving } from './projectServer.ts';

export type SaveStatus =
  | { state: 'saved' }
  | { state: 'saving' }
  | { state: 'failed'; reason: string }
  | { state: 'conflict' };

export const rememberedProjectId = () =>
  sessionStorage.getItem(PROJECT_STORAGE_KEY) ?? localStorage.getItem(PROJECT_STORAGE_KEY);
export function rememberProject(id: string) {
  sessionStorage.setItem(PROJECT_STORAGE_KEY, id);
  localStorage.setItem(PROJECT_STORAGE_KEY, id);
}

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
let connection: 'idle' | 'sending' = 'idle';
let revision: string = ANY_REVISION;
let status: SaveStatus = { state: 'saved' };
let notify: (status: SaveStatus) => void = () => undefined;

export const onSaveStatus = (listener: (status: SaveStatus) => void) => {
  notify = listener;
};
export const openedAt = (opened: string) => {
  revision = opened;
};
function setStatus(next: SaveStatus) {
  status = next;
  notify(next);
}
function saveAfter(delayMs: number) {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => void flushSave().catch(() => undefined), delayMs);
}

async function store(project: Project) {
  connection = 'sending';
  try {
    revision = await saveProject(project, revision);
    if (!pending) setStatus({ state: 'saved' });
  } catch (e) {
    pending ??= project;
    if (e instanceof ServerError && e.status === STALE_REVISION_STATUS) setStatus({ state: 'conflict' });
    else {
      setStatus({ state: 'failed', reason: errMsg(e) });
      saveAfter(SAVE_RETRY_MS);
    }
    throw e;
  } finally {
    connection = 'idle';
  }
}

export function flushSave(): Promise<void> {
  window.clearTimeout(saveTimer);
  const project = pending;
  pending = null;
  if (project) saving = saving.catch(() => undefined).then(() => store(project));
  return saving;
}

export function persist(project: Project) {
  pending = project;
  if (status.state === 'conflict') return;
  if (status.state !== 'failed') setStatus({ state: 'saving' });
  saveAfter(AUTOSAVE_DELAY_MS);
}

const allSaved = () => pending === null && connection === 'idle' && status.state === 'saved';

export async function lookForOtherWindow(id: string) {
  if (!allSaved()) return;
  const known = revision;
  const stored = await fetchProject(id);
  if (allSaved() && revision === known && stored.revision !== known) setStatus({ state: 'conflict' });
}

export function overwriteOtherWindow(project: Project): Promise<void> {
  revision = ANY_REVISION;
  setStatus({ state: 'saving' });
  pending = project;
  return flushSave();
}

export function savedBeforeLeaving(): boolean {
  if (status.state === 'conflict') return pending === null;
  if (!pending) return status.state !== 'failed';
  saveProject(pending, connection === 'sending' ? ANY_REVISION : revision).then(
    saved => {
      revision = saved;
    },
    () => undefined,
  );
  return status.state !== 'failed' && survivesLeaving(pending);
}

export function takeOtherWindow() {
  pending = null;
  location.reload();
}

export async function reloadStudio() {
  await flushSave();
  location.reload();
}

export async function openProject(id: string) {
  await flushSave();
  rememberProject(id);
  location.reload();
}
