import { useEffect } from 'react';
import { useStudio } from '../store.ts';
import { VARIANTS } from '../model/project.ts';
import { DEFAULT_ACCENT } from '../constants.ts';

export function useAccentColor() {
  const variant = useStudio(s => (s.project ? s.project.variant : null));
  useEffect(() => {
    document.documentElement.style.setProperty('--accent', variant ? VARIANTS[variant].hex : DEFAULT_ACCENT);
  }, [variant]);
}
