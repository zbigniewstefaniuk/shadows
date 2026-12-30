import { createContext, use } from 'react';
import type { ProjectEntry, ProjectList } from '../../store/projectServer.ts';

export type HomePage = { kind: 'projects' } | { kind: 'trash' } | { kind: 'new'; songId: string };
export type HomeWork = { state: 'idle' } | { state: 'working'; label: string } | { state: 'failed'; reason: string };

interface HomeValue {
  list: ProjectList;
  busy: boolean;
  run: (label: string, task: () => Promise<void>) => Promise<void>;
  showList: (list: ProjectList) => void;
  showPage: (page: HomePage) => void;
  open: (project: ProjectEntry) => void;
}

export const HomeContext = createContext<HomeValue | null>(null);

export function useHome(): HomeValue {
  const home = use(HomeContext);
  if (!home) throw new Error('This part belongs on the projects screen.');
  return home;
}
