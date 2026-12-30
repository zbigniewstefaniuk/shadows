import { FRAME_UPLOAD } from '../constants.ts';
import type { FrameJob, FrameReply } from './frame-worker.ts';

interface Uploader {
  readonly worker: Worker;
  sent: Promise<void>;
}

const startUploader = (): Uploader => ({
  worker: new Worker(new URL('./frame-worker.ts', import.meta.url), { type: 'module' }),
  sent: Promise.resolve(),
});

function saveWith(worker: Worker, job: FrameJob): Promise<void> {
  const answered = new AbortController();
  const { signal } = answered;
  const saved = new Promise<void>((resolve, reject) => {
    const settle = ({ data }: MessageEvent<FrameReply>) => (data.error ? reject(new Error(data.error)) : resolve());
    worker.addEventListener('message', settle, { signal });
    worker.addEventListener('error', event => reject(new Error(event.message || 'saving a frame failed')), { signal });
    worker.postMessage(job, [job.picture]);
  });
  return saved.finally(() => answered.abort());
}

export function startFrameUploads(canvas: HTMLCanvasElement) {
  const uploaders = Array.from({ length: FRAME_UPLOAD.workers }, startUploader);
  return {
    async add(frame: number, url: string) {
      const picture = await createImageBitmap(canvas);
      const uploader = uploaders[frame % uploaders.length];
      await uploader.sent;
      uploader.sent = saveWith(uploader.worker, { picture, url });
      uploader.sent.catch(() => {});
    },
    async finish() {
      await Promise.all(uploaders.map(uploader => uploader.sent));
    },
    stop() {
      for (const { worker } of uploaders) worker.terminate();
    },
  };
}
