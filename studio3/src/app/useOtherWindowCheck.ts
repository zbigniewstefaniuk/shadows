import { useEffect } from 'react';
import { runtime } from '../runtime.ts';
import { currentProject } from '../store.ts';
import { lookForOtherWindow } from '../store/persistence.ts';

const check = () => {
  if (document.hidden || runtime.rendering) return;
  lookForOtherWindow(currentProject().meta.id).catch(() => undefined);
};

export function useOtherWindowCheck() {
  useEffect(() => {
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
}
