import { useEffect } from 'react';
import { playState, studio } from '../store.ts';
import { rememberLayout, rememberPlace } from '../store/view-memory.ts';

export function rememberView() {
  const { project, view, selection } = studio();
  rememberLayout(view);
  if (project) rememberPlace(project.meta.id, playState().t, view, selection);
}

export function useRememberedView() {
  useEffect(() => {
    window.addEventListener('pagehide', rememberView);
    document.addEventListener('visibilitychange', rememberView);
    return () => {
      window.removeEventListener('pagehide', rememberView);
      document.removeEventListener('visibilitychange', rememberView);
    };
  }, []);
}
