import { createFileRoute } from '@tanstack/react-router';
import { mediaQuery } from '../server/media.ts';
import { queryClient } from '../server/client.ts';
import { projectsQuery } from '../server/projects.ts';
import { songsQuery } from '../server/songs.ts';
import { HomeLayout } from '../ui/projects/home-layout.tsx';

export const Route = createFileRoute('/_home')({
  loader: () =>
    Promise.all([
      queryClient.fetchQuery(projectsQuery),
      queryClient.fetchQuery(mediaQuery),
      queryClient.fetchQuery(songsQuery),
    ]),
  component: HomeLayout,
});
