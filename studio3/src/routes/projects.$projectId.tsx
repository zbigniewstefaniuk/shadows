import { createFileRoute } from '@tanstack/react-router';
import { useLayoutEffect } from 'react';
import { enterProject } from '../app/openProject.ts';
import { useStudio } from '../store.ts';
import { Editor } from '../ui/Editor.tsx';

const openProjectCode = () => import('../app/openProject.ts');

export const Route = createFileRoute('/projects/$projectId')({
  loader: {
    handler: async ({ params }) => (await openProjectCode()).loadProject(params.projectId),
    staleReloadMode: 'blocking',
  },
  component: Page,
  pendingComponent: () => <div className="empty">Loading the project…</div>,
});

function Page() {
  const loaded = Route.useLoaderData();
  const isOpen = useStudio(s => s.project?.meta.id === loaded.id);
  const opening = useStudio(s => s.opening);
  useLayoutEffect(() => enterProject(loaded), [loaded]);
  return isOpen ? <Editor key={opening} /> : null;
}
