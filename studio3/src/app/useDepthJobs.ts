/* AI depth jobs for imported media: depth maps (photos), RGB-D clips (videos), polled from the studio server. */
import { useEffect } from 'react';
import { studio } from '../store.ts';
import { invalidateMedia } from '../runtime.ts';
import type { JobState, Jobs, MediaItem } from '../model/types.ts';

const POLL_MS = 2000;

/** keeps the store's job list current and reloads media whose depth just finished */
export function useDepthJobs() {
  useEffect(() => {
    const id = setInterval(pollDepthJobs, POLL_MS);
    return () => clearInterval(id);
  }, []);
}

async function pollDepthJobs() {
  try {
    const jobs = (await fetch('/api/jobs').then(r => r.json())) as Jobs,
      prev = studio().jobs,
      done = turnedInto(jobs, prev, 'ready'),
      failed = turnedInto(jobs, prev, 'error');
    if (JSON.stringify(jobs) !== JSON.stringify(prev)) studio().setJobs(jobs);
    if (done.length) {
      const media = (await fetch('/api/media').then(r => r.json())) as MediaItem[];
      studio().setMedia(media);
      invalidateMedia(done);
      studio().setStatus(`AI depth ready for ${labels(done)}.`);
    }
    if (failed.length)
      studio().setStatus(`Making the AI depth failed for ${labels(failed)}. Click its badge in the library to retry.`);
  } catch {
    /* server without /api */
  }
}

/** media ids whose job has just changed to `to` (it was known, and in another state, at the last poll) */
const turnedInto = (jobs: Jobs, prev: Jobs, to: JobState) =>
  Object.keys(jobs).filter(k => jobs[k] === to && prev[k] && prev[k] !== to);

/** media labels for a status line */
const labels = (ids: string[]) => ids.map(k => studio().media.find(m => m.id === k)?.label ?? k).join(', ');
