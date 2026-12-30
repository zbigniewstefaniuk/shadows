import { useEffect } from 'react';
import { savedBeforeLeaving } from '../store/persistence.ts';

const holdUnsaved = (event: BeforeUnloadEvent) => {
  if (!savedBeforeLeaving()) event.preventDefault();
};

export function useSaveOnLeave() {
  useEffect(() => {
    window.addEventListener('beforeunload', holdUnsaved);
    return () => window.removeEventListener('beforeunload', holdUnsaved);
  }, []);
}
