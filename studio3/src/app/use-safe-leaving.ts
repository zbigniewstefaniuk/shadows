import { useBlocker } from '@tanstack/react-router';
import { runtime, setPlaying } from '../runtime.ts';
import { refreshProjectList } from '../server/projects.ts';
import { currentProject, studio } from '../store.ts';
import { flushSave } from '../store/persistence.ts';
import { errMsg } from '../util.ts';
import { rememberView } from './use-remembered-view.ts';

const staysOpen = (params: object) => 'projectId' in params && params.projectId === currentProject().meta.id;

async function mustStay(): Promise<boolean> {
  if (runtime.rendering) {
    studio().setStatus('The movie is still rendering. Stop it first, or wait for it to finish.');
    return true;
  }
  rememberView();
  try {
    await flushSave();
    void refreshProjectList();
    setPlaying(false);
    return false;
  } catch (e) {
    studio().setStatus(`This project stays open: its last changes are not saved yet (${errMsg(e)}).`);
    return true;
  }
}

export function useSafeLeaving() {
  useBlocker({
    shouldBlockFn: ({ next }) => !staysOpen(next.params) && mustStay(),
    enableBeforeUnload: () => runtime.rendering,
  });
}
