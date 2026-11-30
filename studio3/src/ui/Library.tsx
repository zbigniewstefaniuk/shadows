import { useStudio } from '../store.ts';
import { Segmented } from './controls/Segmented.tsx';
import { MediaTab } from './library/MediaTab.tsx';
import { ElementsTab } from './library/ElementsTab.tsx';
import { EmittersTab } from './library/EmittersTab.tsx';
import { SongTab } from './library/SongTab.tsx';

/* left-hand panel: imported media, built-in particle elements, emitter presets, and the song */
export default function Library() {
  const tab = useStudio(s => s.view.library),
    setView = useStudio(s => s.setView);
  return (
    <div className="library">
      <div className="phead">
        <Segmented
          value={tab}
          options={{ media: 'Media', elements: 'Elements', emitters: 'Emitters', song: 'Song' }}
          onChange={v => setView({ library: v })}
        />
      </div>
      {tab === 'media' && <MediaTab />}
      {tab === 'elements' && <ElementsTab />}
      {tab === 'emitters' && <EmittersTab />}
      {tab === 'song' && <SongTab />}
    </div>
  );
}
