const RANK = { ahead: 0, shown: 1, render: 2 } as const;

export type Priority = keyof typeof RANK;

interface Job {
  readonly priority: Priority;
  readonly work: (signal: AbortSignal) => Promise<void>;
}

interface QueuedJob extends Job {
  readonly stop: AbortController;
  readonly finish: (result: Promise<void> | undefined) => void;
}

let running: QueuedJob | null = null;
let waiting: readonly QueuedJob[] = [];

export const isBusyWith = (priority: Priority): boolean => running !== null && RANK[running.priority] >= RANK[priority];

function drop(isUnwanted: (job: QueuedJob) => boolean) {
  const unwanted = waiting.filter(isUnwanted);
  waiting = waiting.filter(job => !unwanted.includes(job));
  for (const job of unwanted) job.finish(undefined);
}

export function clearAhead() {
  drop(({ priority }) => priority === 'ahead');
  if (running?.priority === 'ahead') running.stop.abort();
}

async function runNext() {
  if (running) return;
  const [next] = waiting.toSorted((a, b) => RANK[b.priority] - RANK[a.priority]);
  if (!next) return;
  running = next;
  waiting = waiting.filter(job => job !== next);
  const result = next.work(next.stop.signal);
  next.finish(result);
  await result.catch(() => undefined);
  running = null;
  void runNext();
}

export function enqueue({ priority, work }: Job): Promise<void> {
  drop(job => job.priority !== 'render' && RANK[job.priority] <= RANK[priority]);
  if (running && RANK[running.priority] < RANK[priority]) running.stop.abort();
  return new Promise(finish => {
    waiting = [...waiting, { priority, work, stop: new AbortController(), finish }];
    void runNext();
  });
}
