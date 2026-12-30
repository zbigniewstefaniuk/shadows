import { createFileRoute } from '@tanstack/react-router';
import { NewProjectPage } from '../ui/projects/new-project-page.tsx';

interface NewProjectSearch {
  song?: string;
}

export const Route = createFileRoute('/_home/new')({
  validateSearch: ({ song }: Record<string, unknown>): NewProjectSearch => (typeof song === 'string' ? { song } : {}),
  component: Page,
});

function Page() {
  const { song } = Route.useSearch();
  return <NewProjectPage key={song} asked={song} />;
}
