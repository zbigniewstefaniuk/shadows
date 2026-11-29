/* The loaded variant's colour as the page-wide CSS --accent (the default red until a project is loaded). */
import { useEffect } from 'react';
import { useStudio } from '../store.ts';
import { VARIANTS } from '../model/project.ts';

const DEFAULT_ACCENT = '#ff2a3d';

export function useAccentColor() {
  const variant = useStudio(s => (s.project ? s.project.variant : null));
  useEffect(() => {
    document.documentElement.style.setProperty('--accent', variant ? VARIANTS[variant].hex : DEFAULT_ACCENT);
  }, [variant]);
}
