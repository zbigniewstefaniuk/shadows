import { Activity } from 'react';
import { useStudio } from '../store.ts';
import { AutoKeyButton } from './inspector/auto-key-button.tsx';
import { ClipPanel } from './inspector/clip-panel.tsx';
import { EmitterPanel } from './inspector/emitter-panel.tsx';
import { InspectedClip } from './inspector/inspected-clip.ts';
import { KeyPanel } from './inspector/key-panel.tsx';
import { ProjectPanel } from './inspector/project-panel.tsx';
import { ScopeSwitch } from './inspector/scope-switch.tsx';
import { SelectionHeader } from './inspector/selection-header.tsx';
import { useCurrentClip } from './inspector/use-current-clip.ts';

export default function Inspector() {
  const scope = useStudio(s => (s.view.inspector === 'selection' ? 'selection' : 'project'));
  const clip = useCurrentClip();
  const shown = (name: typeof scope) => (scope === name ? 'visible' : 'hidden');
  return (
    <InspectedClip value={clip}>
      <div className={`inspector for-${scope}`}>
        <div className="phead tabs">
          <ScopeSwitch />
          <AutoKeyButton />
        </div>
        <Activity mode={shown('selection')}>
          <div className="settings">
            <SelectionHeader />
            <SelectionPanel />
          </div>
        </Activity>
        <Activity mode={shown('project')}>
          <div className="settings">
            <ProjectPanel />
          </div>
        </Activity>
      </div>
    </InspectedClip>
  );
}

function SelectionPanel() {
  const selection = useStudio(s => s.selection);
  if (selection.kind === 'emitter') return <EmitterPanel key={selection.id} id={selection.id} />;
  if (selection.kind === 'key') return <KeyPanel ids={selection.ids} />;
  return <ClipPanel />;
}
