import { QueryObserver } from '@tanstack/react-query';
import type { JobState, Jobs } from '../model/types.ts';
import { queryClient } from '../server/client.ts';
import { jobsQuery, mediaNow, mediaQuery } from '../server/media.ts';
import { studio } from '../store.ts';

const turnedInto = (jobs: Jobs, before: Jobs, state: JobState) =>
  Object.keys(jobs).filter(id => jobs[id] === state && before[id] && before[id] !== state);

const labels = (ids: string[]) => ids.map(id => mediaNow().find(item => item.id === id)?.label ?? id).join(', ');

export function followDepthJobs(onReady: (mediaIds: string[]) => void) {
  let known: Jobs = {};
  const report = async (jobs: Jobs, before: Jobs) => {
    const done = turnedInto(jobs, before, 'ready');
    const failed = turnedInto(jobs, before, 'error');
    if (failed.length)
      studio().setStatus(`Making the AI depth failed for ${labels(failed)}. Click its badge in the library to retry.`);
    if (!done.length) return;
    await queryClient.refetchQueries({ queryKey: mediaQuery.queryKey });
    onReady(done);
    studio().setStatus(`AI depth ready for ${labels(done)}.`);
  };
  new QueryObserver(queryClient, jobsQuery).subscribe(({ data: jobs = known }) => {
    if (jobs === known) return;
    const before = known;
    known = jobs;
    void report(jobs, before);
  });
}
