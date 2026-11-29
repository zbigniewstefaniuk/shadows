import { useStudio } from '../store.ts';
import { Segmented } from './controls/Segmented.tsx';
import { MediaTab } from './library/MediaTab.tsx';
import { ElementsTab } from './library/ElementsTab.tsx';
import { EmittersTab } from './library/EmittersTab.tsx';

/* left-hand panel: imported media, built-in particle elements, and emitter presets */
export default function Library() {
  const tab = useStudio(s => s.view.library),
    setView = useStudio(s => s.setView);
  return (
    <div className="library">
      <div className="phead">
        <Segmented
          value={tab}
          options={{ media: 'Media', elements: 'Elements', emitters: 'Emitters' }}
          onChange={v => setView({ library: v })}
        />
      </div>
      {tab === 'media' && <MediaTab />}
      {tab === 'elements' && <ElementsTab />}
      {tab === 'emitters' && <EmittersTab />}
    </div>
  );
}
