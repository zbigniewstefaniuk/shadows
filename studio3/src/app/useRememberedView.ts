import { useEffect } from 'react';
import { playState, studio } from '../store.ts';
import { rememberLayout, rememberPlace } from '../store/viewMemory.ts';

function remember() {
  const { project, view, selection } = studio();
  if (!project) return;
  rememberLayout(view);
  rememberPlace(project.meta.id, playState().t, view, selection);
}

export function useRememberedView() {
  useEffect(() => {
    window.addEventListener('pagehide', remember);
    document.addEventListener('visibilitychange', remember);
    return () => {
      window.removeEventListener('pagehide', remember);
      document.removeEventListener('visibilitychange', remember);
    };
  }, []);
}
