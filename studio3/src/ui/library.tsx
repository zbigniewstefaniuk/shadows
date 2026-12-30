import { Activity } from 'react';
import { useStudio } from '../store.ts';
import { Segmented } from './controls/segmented.tsx';
import { MediaTab } from './library/media-tab.tsx';
import { ElementsTab } from './library/elements-tab.tsx';
import { EmittersTab } from './library/emitters-tab.tsx';
import { SongTab } from './library/song-tab.tsx';

export default function Library() {
  const tab = useStudio(s => s.view.library);
  const setView = useStudio(s => s.setView);
  const shown = (name: typeof tab) => (tab === name ? 'visible' : 'hidden');
  return (
    <div className="library">
      <div className="phead">
        <Segmented
          value={tab}
          options={{ media: 'Media', elements: 'Elements', emitters: 'Emitters', song: 'Song' }}
          onChange={v => setView({ library: v })}
        />
      </div>
      <Activity mode={shown('media')}>
        <MediaTab />
      </Activity>
      <Activity mode={shown('elements')}>
        <ElementsTab />
      </Activity>
      <Activity mode={shown('emitters')}>
        <EmittersTab />
      </Activity>
      <Activity mode={shown('song')}>
        <SongTab />
      </Activity>
    </div>
  );
}
