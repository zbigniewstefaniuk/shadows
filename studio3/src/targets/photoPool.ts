import { PHOTO_WORKER_LIMIT } from '../constants.ts';
import type { TargetData } from '../engine/engine.ts';
import type { MediaItem } from '../model/types.ts';
import type { PhotoReply, PhotoRequest } from './photoWorker.ts';

interface PendingPhoto {
  readonly worker: Worker;
  readonly resolve: (target: TargetData) => void;
  readonly reject: (error: Error) => void;
}

const poolSize = Math.max(1, Math.min(PHOTO_WORKER_LIMIT, navigator.hardwareConcurrency - 1));
const workers: Worker[] = [];
const pending = new Map<number, PendingPhoto>();
let nextJob = 0;

function settle(job: number, outcome: { target: TargetData } | { error: string }) {
  const waiting = pending.get(job);
  if (!waiting) return;
  pending.delete(job);
  if ('target' in outcome) waiting.resolve(outcome.target);
  else waiting.reject(new Error(outcome.error));
}

function spawnWorker(): Worker {
  const worker = new Worker(new URL('./photoWorker.ts', import.meta.url), { type: 'module' });
  worker.addEventListener('message', (event: MessageEvent<PhotoReply>) => settle(event.data.job, event.data));
  worker.addEventListener('error', event => {
    for (const [job, waiting] of pending)
      if (waiting.worker === worker) settle(job, { error: event.message || 'the photo worker failed' });
  });
  return worker;
}

const fromPage = (path: string): string => new URL(path, document.baseURI).href;

export function buildPhotoInWorker(media: MediaItem): Promise<TargetData> {
  const job = nextJob++;
  if (workers.length < poolSize) workers.push(spawnWorker());
  const worker = workers[job % workers.length];
  const request: PhotoRequest = {
    job,
    media: { ...media, src: fromPage(media.src), depth: media.depth ? fromPage(media.depth) : undefined },
  };
  return new Promise((resolve, reject) => {
    pending.set(job, { worker, resolve, reject });
    worker.postMessage(request, []);
  });
}
