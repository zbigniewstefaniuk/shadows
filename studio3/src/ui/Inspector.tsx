import { Activity } from 'react';
import { useStudio } from '../store.ts';
import { Segmented } from './controls/Segmented.tsx';
import { SCENE_GROUPS, LOOK_GROUPS } from '../model/project.ts';
import { ClipPanel } from './inspector/ClipPanel.tsx';
import { EmitterPanel } from './inspector/EmitterPanel.tsx';
import { KeyPanel } from './inspector/KeyPanel.tsx';
import { TearMeter } from './inspector/TearMeter.tsx';
import { FallOffLife } from './inspector/FallOffLife.tsx';
import { PARTICLE_LIFE_GROUP, PARTICLE_LIFE_KEYWORDS } from '../constants.ts';
import { ParamGroups } from './inspector/ParamGroups.tsx';
import { SelectionHeader } from './inspector/SelectionHeader.tsx';

export default function Inspector() {
  const tab = useStudio(s => s.view.inspector);
  const setView = useStudio(s => s.setView);
  const selection = useStudio(s => s.selection);
  const selectionLabel = selection.kind === 'emitter' ? 'Emitter' : selection.kind === 'key' ? 'Keyframe' : 'Clip';
  const shown = (name: typeof tab) => (tab === name ? 'visible' : 'hidden');
  return (
    <div className="inspector">
      <div className="phead tabs">
        <Segmented
          value={tab}
          options={{ selection: selectionLabel, physics: 'Physics', look: 'Look' }}
          onChange={v => setView({ inspector: v })}
        />
      </div>
      <Activity mode={shown('selection')}>
        <SelectionHeader />
        {selection.kind === 'emitter' ? (
          <EmitterPanel key={selection.id} id={selection.id} />
        ) : selection.kind === 'key' ? (
          <KeyPanel ids={selection.ids} />
        ) : (
          <ClipPanel />
        )}
      </Activity>
      <Activity mode={shown('physics')}>
        <TearMeter />
        <ParamGroups
          tab="physics"
          groups={SCENE_GROUPS}
          extras={{ [PARTICLE_LIFE_GROUP]: { content: <FallOffLife />, keywords: PARTICLE_LIFE_KEYWORDS } }}
        />
      </Activity>
      <Activity mode={shown('look')}>
        <ParamGroups tab="look" groups={LOOK_GROUPS} />
      </Activity>
    </div>
  );
}
