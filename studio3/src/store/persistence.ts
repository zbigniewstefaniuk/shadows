import {
  ANY_REVISION,
  AUTOSAVE_DELAY_MS,
  RECENT_PROJECTS_KEY,
  RECENT_PROJECTS_MAX,
  SAVE_RETRY_MS,
  STALE_REVISION_STATUS,
} from '../constants.ts';
import type { Project } from '../model/types.ts';
import { fetchProject, saveProject, survivesLeaving } from '../server/projects.ts';
import { ServerError } from '../server/request.ts';
import { errMsg } from '../util.ts';

export type SaveStatus =
  | { state: 'saved' }
  | { state: 'saving' }
  | { state: 'failed'; reason: string }
  | { state: 'conflict' };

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
let status: SaveStatus = { state: 'saved' };
let notify: (status: SaveStatus) => void = () => undefined;
const revisions = new Map<string, string>();

const revisionOf = ({ meta }: Project) => revisions.get(meta.id) ?? ANY_REVISION;

export const onSaveStatus = (listener: (status: SaveStatus) => void) => {
  notify = listener;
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
    revisions.set(project.meta.id, await saveProject(project, revisionOf(project)));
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

export function startFrom(id: string, revision: string) {
  if (pending?.meta.id === id) pending = null;
  saving = saving.catch(() => undefined);
  revisions.set(id, revision);
  if (pending) void flushSave().catch(() => undefined);
  else setStatus({ state: 'saved' });
}

const allSaved = () => pending === null && connection === 'idle' && status.state === 'saved';

export const isNewerThanOpen = (id: string, revision: string) => allSaved() && revisions.get(id) !== revision;

export async function lookForOtherWindow(id: string) {
  if (!allSaved()) return;
  const known = revisions.get(id);
  const stored = await fetchProject(id);
  if (revisions.get(id) === known && isNewerThanOpen(id, stored.revision)) setStatus({ state: 'conflict' });
}

export function overwriteOtherWindow(project: Project): Promise<void> {
  revisions.set(project.meta.id, ANY_REVISION);
  setStatus({ state: 'saving' });
  pending = project;
  return flushSave();
}

export function savedBeforeLeaving(): boolean {
  if (status.state === 'conflict') return pending === null;
  if (!pending) return status.state !== 'failed';
  const project = pending;
  saveProject(project, connection === 'sending' ? ANY_REVISION : revisionOf(project)).then(
    saved => revisions.set(project.meta.id, saved),
    () => undefined,
  );
  return status.state !== 'failed' && survivesLeaving(project);
}
