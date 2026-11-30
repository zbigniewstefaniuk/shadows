import { useEffect } from 'react';
import { studio } from '../store.ts';
import { invalidateMedia } from '../runtime.ts';
import type { JobState, Jobs, MediaItem } from '../model/types.ts';
import { DEPTH_JOB_POLL_MS, SERVER } from '../constants.ts';

export function useDepthJobs() {
  useEffect(() => {
    const id = setInterval(pollDepthJobs, DEPTH_JOB_POLL_MS);
    return () => clearInterval(id);
  }, []);
}

async function pollDepthJobs() {
  try {
    const jobs = (await fetch(SERVER.jobs).then(r => r.json())) as Jobs;
    const prev = studio().jobs;
    const done = turnedInto(jobs, prev, 'ready');
    const failed = turnedInto(jobs, prev, 'error');
    if (JSON.stringify(jobs) !== JSON.stringify(prev)) studio().setJobs(jobs);
    if (done.length) {
      const media = (await fetch(SERVER.media).then(r => r.json())) as MediaItem[];
      studio().setMedia(media);
      invalidateMedia(done);
      studio().setStatus(`AI depth ready for ${labels(done)}.`);
    }
    if (failed.length)
      studio().setStatus(`Making the AI depth failed for ${labels(failed)}. Click its badge in the library to retry.`);
  } catch {}
}

const turnedInto = (jobs: Jobs, prev: Jobs, to: JobState) =>
  Object.keys(jobs).filter(k => jobs[k] === to && prev[k] && prev[k] !== to);

const labels = (ids: string[]) => ids.map(k => studio().media.find(m => m.id === k)?.label ?? k).join(', ');
