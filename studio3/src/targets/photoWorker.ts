import type { TargetData } from '../engine/engine.ts';
import type { MediaItem } from '../model/types.ts';
import { errMsg } from '../util.ts';
import { loadDepth } from './depthLayers.ts';
import { portrait } from './portrait.ts';
import { loadBitmap } from './sampling.ts';

export interface PhotoRequest {
  readonly job: number;
  readonly media: MediaItem;
}

export type PhotoReply =
  | { readonly job: number; readonly target: TargetData }
  | { readonly job: number; readonly error: string };

interface PhotoWorkerScope {
  addEventListener(type: 'message', listener: (event: MessageEvent<PhotoRequest>) => void): void;
  postMessage(reply: PhotoReply, transfer: Transferable[]): void;
}

const scope = globalThis as unknown as PhotoWorkerScope;

async function buildPhoto(media: MediaItem): Promise<TargetData> {
  return portrait(await loadBitmap(media.src), await loadDepth(media), media.fx, media.fy);
}

function transferablesOf(target: TargetData): Transferable[] {
  const buffers = new Set<ArrayBufferLike>([target.pos.buffer, target.col.buffer]);
  if (target.mask) buffers.add(target.mask.buffer);
  return [...buffers].filter((buffer): buffer is ArrayBuffer => buffer instanceof ArrayBuffer);
}

scope.addEventListener('message', event => {
  const { job, media } = event.data;
  buildPhoto(media).then(
    target => scope.postMessage({ job, target }, transferablesOf(target)),
    (error: unknown) => scope.postMessage({ job, error: errMsg(error) }, []),
  );
});
