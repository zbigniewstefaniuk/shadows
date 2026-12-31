export function openVideo(src: string): Promise<HTMLVideoElement> {
  const video = document.createElement('video');
  video.muted = true;
  video.preload = 'auto';
  video.src = src;
  return new Promise(resolve => video.addEventListener('loadeddata', () => resolve(video), { once: true }));
}

function seekOnce(video: HTMLVideoElement, time: number): Promise<void> {
  return new Promise(resolve => {
    video.addEventListener('seeked', () => resolve(), { once: true });
    video.currentTime = time;
  });
}

interface Cell {
  readonly x: number;
  readonly width: number;
  readonly height: number;
}

function drawCover(context: CanvasRenderingContext2D, video: HTMLVideoElement, cell: Cell) {
  const scale = Math.max(cell.width / video.videoWidth, cell.height / video.videoHeight);
  const width = video.videoWidth * scale;
  const height = video.videoHeight * scale;
  context.save();
  context.beginPath();
  context.rect(cell.x, 0, cell.width, cell.height);
  context.clip();
  context.drawImage(video, cell.x + (cell.width - width) / 2, (cell.height - height) / 2, width, height);
  context.restore();
}

export type ShowFrames = (times: readonly number[]) => void;

export function createFramePainter(video: HTMLVideoElement, canvas: HTMLCanvasElement): ShowFrames {
  const context = canvas.getContext('2d');
  let wanted: readonly number[] | null = null;
  let state: 'idle' | 'painting' = 'idle';
  const paint = async () => {
    if (state === 'painting' || !context) return;
    state = 'painting';
    while (wanted) {
      const times = wanted;
      wanted = null;
      const width = canvas.width / times.length;
      for (const [place, time] of times.entries()) {
        await seekOnce(video, time);
        drawCover(context, video, { x: place * width, width, height: canvas.height });
        if (wanted) break;
      }
    }
    state = 'idle';
  };
  return times => {
    wanted = times;
    void paint();
  };
}

export const evenTimes = (from: number, to: number, count: number) =>
  Array.from({ length: count }, (_, place) => from + ((place + 0.5) / count) * (to - from));
