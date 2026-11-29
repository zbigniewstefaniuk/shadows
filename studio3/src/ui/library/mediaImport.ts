/* Plain (non-React) media helpers: uploading files to the studio server and the AI depth estimate. */
import type { MediaItem } from '../../model/types.ts';
import { errMsg } from '../../util.ts';

/* /api/media replies */
export interface MediaReply {
  media?: MediaItem[];
  entry?: MediaItem;
  error?: string;
}

/** rough RGB-D time: ~0.3 s per frame at up to 30 fps */
const depthMinutes = (m: MediaItem) => Math.max(1, Math.round(((m.duration ?? 8) * 30 * 0.3) / 60));

/* uploads live outside the component (plain async code; React Compiler only optimizes render logic) */
export async function importFiles(
  files: File[],
  {
    setBusy,
    setMedia,
    setStatus,
  }: { setBusy: (s: string) => void; setMedia: (m: MediaItem[]) => void; setStatus: (s: string) => void },
) {
  for (const file of files) {
    if (!/^(image|video)\//.test(file.type)) continue;
    setBusy(`Importing ${file.name}…`);
    try {
      const url = '/api/media/upload?name=' + encodeURIComponent(file.name);
      const res = await fetch(url, { method: 'POST', body: file }),
        reply = (await res.json()) as MediaReply;
      if (!res.ok || reply.error || !reply.media || !reply.entry) throw new Error(reply.error || res.statusText);
      setMedia(reply.media);
      setStatus(
        reply.entry.type === 'photo'
          ? `Imported ${reply.entry.label} — its AI depth map is being made.`
          : `Imported ${reply.entry.label} — AI depth (RGB-D) takes about ${depthMinutes(reply.entry)} min; the clip plays flat until then.`,
      );
    } catch (e) {
      setStatus('Import failed: ' + errMsg(e));
    }
  }
  setBusy('');
}
