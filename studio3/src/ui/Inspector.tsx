import { useStudio } from '../store.ts';
import { Section } from './controls/Section.tsx';
import { Segmented } from './controls/Segmented.tsx';
import { ParamRow } from './controls/ParamRow.tsx';
import { SCENE_GROUPS, LOOK_GROUPS } from '../model/project.ts';
import { ClipPanel } from './inspector/ClipPanel.tsx';
import { EmitterPanel } from './inspector/EmitterPanel.tsx';
import { KeyPanel } from './inspector/KeyPanel.tsx';
import { TearMeter } from './inspector/TearMeter.tsx';
import { WindDirRow } from './inspector/WindDirRow.tsx';

/* right-hand panel: the selection (clip, emitter or keyframes), scene physics, or the look */
export default function Inspector() {
  const tab = useStudio(s => s.view.inspector),
    setView = useStudio(s => s.setView),
    selection = useStudio(s => s.selection);
  const selectionLabel = selection.kind === 'emitter' ? 'Emitter' : selection.kind === 'key' ? 'Keyframe' : 'Clip';
  return (
    <div className="inspector">
      <div className="phead">
        <Segmented
          value={tab}
          options={{ selection: selectionLabel, physics: 'Physics', look: 'Look' }}
          onChange={v => setView({ inspector: v })}
        />
      </div>
      {tab === 'selection' &&
        (selection.kind === 'emitter' ? (
          <EmitterPanel id={selection.id} />
        ) : selection.kind === 'key' ? (
          <KeyPanel ids={selection.ids} />
        ) : (
          <ClipPanel />
        ))}
      {tab === 'physics' && (
        <>
          <TearMeter />
          {SCENE_GROUPS.map(([title, params]) => (
            <Section key={title} title={title}>
              {params.map(p => (p.key === 'windDir' ? <WindDirRow key="wd" /> : <ParamRow key={p.key} path={p.key} />))}
            </Section>
          ))}
        </>
      )}
      {tab === 'look' &&
        LOOK_GROUPS.map(([title, params]) => (
          <Section key={title} title={title}>
            {params.map(p => (
              <ParamRow key={p.key} path={p.key} />
            ))}
          </Section>
        ))}
    </div>
  );
}
