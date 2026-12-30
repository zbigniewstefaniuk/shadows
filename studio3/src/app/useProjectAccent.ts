import { useEffect } from 'react';
import { useProject } from '../store.ts';

export function useProjectAccent() {
  const accent = useProject(p => p.meta.accent.hex);
  useEffect(() => {
    document.documentElement.style.setProperty('--accent', accent);
  }, [accent]);
}
