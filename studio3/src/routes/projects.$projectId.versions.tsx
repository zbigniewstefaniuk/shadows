import { createFileRoute } from '@tanstack/react-router';
import { queryClient } from '../server/client.ts';
import { versionsQuery } from '../server/projects.ts';
import { VersionsDialog } from '../ui/versions-dialog.tsx';

export const Route = createFileRoute('/projects/$projectId/versions')({
  loader: ({ params }) => void queryClient.prefetchQuery(versionsQuery(params.projectId)),
  component: Page,
});

function Page() {
  const { projectId } = Route.useParams();
  return <VersionsDialog projectId={projectId} />;
}
