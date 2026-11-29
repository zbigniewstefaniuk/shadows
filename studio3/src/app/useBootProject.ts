/* Boot: fetch the media library, load the saved (or preset) project for the last variant and start the studio. */
import { useEffect, useState } from 'react';
import { loadProject, studio } from '../store.ts';
import { VARIANTS } from '../model/project.ts';
import type { MediaItem, Variant } from '../model/types.ts';
import { errMsg } from '../util.ts';

const isVariant = (v: string | null): v is Variant => v != null && v in VARIANTS;

/** the media list from the studio server, or the copy baked into the assets when there is no server */
async function fetchMedia(): Promise<MediaItem[]> {
  const bundled = () => fetch('/assets/media.json').then(f => f.json());
  return (await fetch('/api/media')
    .then(res => (res.ok ? res.json() : bundled()))
    .catch(bundled)) as MediaItem[];
}

/** starts the studio once; returns the message to show until the project is loaded ('' once it is) */
export function useBootProject(): string {
  const [message, setMessage] = useState('Loading media…');
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const media = await fetchMedia();
        if (cancelled) return;
        const v = localStorage.getItem('wyhi-studio3-variant'),
          { p, from } = loadProject(
            isVariant(v) ? v : 'wyhi',
            media.map(m => m.id),
          );
        studio().init(p, media);
        studio().setStatus(
          from === 'v2' ? 'Brought your studio v2 edit over (its Speed column is now the Wind track).' : '',
        );
        setMessage('');
      } catch (e) {
        if (!cancelled) setMessage('Could not start: ' + errMsg(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return message;
}
