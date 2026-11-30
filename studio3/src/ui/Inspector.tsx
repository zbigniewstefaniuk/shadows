import { useStudio } from '../store.ts';
import { Segmented } from './controls/Segmented.tsx';
import { SCENE_GROUPS, LOOK_GROUPS } from '../model/project.ts';
import { ClipPanel } from './inspector/ClipPanel.tsx';
import { EmitterPanel } from './inspector/EmitterPanel.tsx';
import { KeyPanel } from './inspector/KeyPanel.tsx';
import { TearMeter } from './inspector/TearMeter.tsx';
import { ParamGroups } from './inspector/ParamGroups.tsx';
import { SelectionHeader } from './inspector/SelectionHeader.tsx';

/* right-hand panel: the selection (clip, emitter or keyframes), scene physics, or the look */
export default function Inspector() {
  const tab = useStudio(s => s.view.inspector),
    setView = useStudio(s => s.setView),
    selection = useStudio(s => s.selection);
  const selectionLabel = selection.kind === 'emitter' ? 'Emitter' : selection.kind === 'key' ? 'Keyframe' : 'Clip';
  return (
    <div className="inspector">
      <div className="phead tabs">
        <Segmented
          value={tab}
          options={{ selection: selectionLabel, physics: 'Physics', look: 'Look' }}
          onChange={v => setView({ inspector: v })}
        />
      </div>
      {tab === 'selection' && <SelectionHeader />}
      {tab === 'selection' &&
        (selection.kind === 'emitter' ? (
          <EmitterPanel key={selection.id} id={selection.id} />
        ) : selection.kind === 'key' ? (
          <KeyPanel ids={selection.ids} />
        ) : (
          <ClipPanel />
        ))}
      {tab === 'physics' && (
        <>
          <TearMeter />
          <ParamGroups key="physics" tab="physics" groups={SCENE_GROUPS} />
        </>
      )}
      {tab === 'look' && <ParamGroups key="look" tab="look" groups={LOOK_GROUPS} />}
    </div>
  );
}
