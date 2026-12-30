import { FRAME_UPLOAD } from '../constants.ts';
import { errMsg } from '../util.ts';
import { NOT_ANSWERING, send, ServerError } from './request.ts';

export interface FrameJob {
  readonly picture: ImageBitmap;
  readonly url: string;
}
export interface FrameReply {
  readonly error?: string;
}

const canvas = new OffscreenCanvas(1, 1);
const context = canvas.getContext('bitmaprenderer');

function jpegOf(picture: ImageBitmap): Promise<Blob> {
  canvas.width = picture.width;
  canvas.height = picture.height;
  context?.transferFromImageBitmap(picture);
  return canvas.convertToBlob({ type: 'image/jpeg', quality: FRAME_UPLOAD.jpegQuality });
}

async function sendFrame(url: string, frame: Blob) {
  for (let attempt = 1; ; attempt++) {
    try {
      await send(url, { method: 'PUT', body: frame });
      return;
    } catch (e) {
      const mayAnswerLater = e instanceof ServerError && e.status === NOT_ANSWERING;
      if (!mayAnswerLater || attempt >= FRAME_UPLOAD.tries) throw e;
      await new Promise(resolve => setTimeout(resolve, FRAME_UPLOAD.retryMs * attempt));
    }
  }
}

async function save({ picture, url }: FrameJob): Promise<FrameReply> {
  try {
    await sendFrame(url, await jpegOf(picture));
    return {};
  } catch (e) {
    return { error: errMsg(e) };
  }
}

self.addEventListener('message', ({ data }: MessageEvent<FrameJob>) => {
  void save(data).then(reply => self.postMessage(reply, { transfer: [] }));
});
