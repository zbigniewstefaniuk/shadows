import { useEffect } from 'react';
import { useStudio } from '../store.ts';
import { APP_NAME, DEFAULT_ACCENT } from '../constants.ts';

export function useProjectLook() {
  const accent = useStudio(s => (s.project ? s.project.meta.accent.hex : DEFAULT_ACCENT));
  const name = useStudio(s => (s.project ? s.project.meta.name : ''));
  useEffect(() => {
    document.documentElement.style.setProperty('--accent', accent);
  }, [accent]);
  useEffect(() => {
    document.title = name ? `${name} · ${APP_NAME}` : APP_NAME;
  }, [name]);
}
