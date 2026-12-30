import { TARGET_WORKER_LIMIT } from '../constants.ts';
import type { TargetData } from '../engine/engine.ts';
import type { TargetRecipe, TargetReply } from './target-worker.ts';

interface Job {
  readonly recipe: TargetRecipe;
  readonly signal: AbortSignal;
  readonly settle: (reply: TargetReply) => void;
}

const poolSize = Math.max(1, Math.min(TARGET_WORKER_LIMIT, navigator.hardwareConcurrency - 1));
const idle: Worker[] = [];
const waiting: Job[] = [];
const running = new Map<Worker, Job>();

function spawnWorker(): Worker {
  const worker = new Worker(new URL('./target-worker.ts', import.meta.url), { type: 'module' });
  worker.addEventListener('message', (event: MessageEvent<TargetReply>) => finish(worker, event.data));
  worker.addEventListener('error', event => finish(worker, { error: event.message || 'the picture worker failed' }));
  return worker;
}

function finish(worker: Worker, reply: TargetReply) {
  running.get(worker)?.settle(reply);
  running.delete(worker);
  idle.push(worker);
  startNext();
}

function startNext() {
  while (waiting.length && (idle.length || running.size < poolSize)) {
    const job = waiting.shift();
    if (!job || job.signal.aborted) continue;
    const worker = idle.pop() ?? spawnWorker();
    running.set(worker, job);
    worker.postMessage(job.recipe, []);
  }
}

export const buildInWorker = (recipe: TargetRecipe, signal: AbortSignal) =>
  new Promise<TargetData>((resolve, reject) => {
    signal.addEventListener('abort', () => reject(new Error('this picture is not needed any more')), { once: true });
    const settle = (reply: TargetReply) => ('target' in reply ? resolve(reply.target) : reject(new Error(reply.error)));
    waiting.push({ recipe, signal, settle });
    startNext();
  });
