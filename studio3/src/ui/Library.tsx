import { Activity } from 'react';
import { useStudio } from '../store.ts';
import { Segmented } from './controls/Segmented.tsx';
import { MediaTab } from './library/MediaTab.tsx';
import { ElementsTab } from './library/ElementsTab.tsx';
import { EmittersTab } from './library/EmittersTab.tsx';
import { SongTab } from './library/SongTab.tsx';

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
