import { createFileRoute } from '@tanstack/react-router';
import { browserSavesQuery } from '../app/browserSaves.ts';
import { queryClient } from '../server/client.ts';
import { ProjectsPage } from '../ui/projects/ProjectsPage.tsx';

export const Route = createFileRoute('/_home/projects')({
  loader: () => queryClient.fetchQuery(browserSavesQuery),
  component: ProjectsPage,
});
