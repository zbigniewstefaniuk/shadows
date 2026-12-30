import { useEffect, useState } from 'react';
import { importFiles } from './import-files.ts';

type DragPlace = 'away' | 'over';

const carriesFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') === true;

export function FileDrop() {
  const [place, setPlace] = useState<DragPlace>('away');
  useEffect(() => {
    const listening = new AbortController();
    const { signal } = listening;
    window.addEventListener(
      'dragover',
      event => {
        if (!carriesFiles(event)) return;
        event.preventDefault();
        setPlace('over');
      },
      { signal },
    );
    window.addEventListener(
      'dragleave',
      event => {
        if (event.relatedTarget === null) setPlace('away');
      },
      { signal },
    );
    window.addEventListener(
      'drop',
      event => {
        if (!carriesFiles(event)) return;
        event.preventDefault();
        setPlace('away');
        void importFiles([...(event.dataTransfer?.files ?? [])]);
      },
      { signal },
    );
    return () => listening.abort();
  }, []);
  if (place === 'away') return null;
  return <div className="file-drop">Drop photos, videos or a song to import them</div>;
}
