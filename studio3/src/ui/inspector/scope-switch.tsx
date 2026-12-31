import { useStudio } from '../../store.ts';
import { Segmented } from '../controls/segmented.tsx';
import type { Selection } from '../../model/types.ts';

type Scope = 'selection' | 'project';

const SELECTION_NAMES: Record<Selection['kind'], string> = {
  clip: 'This clip',
  emitter: 'This emitter',
  key: 'Keyframes',
};

export function ScopeSwitch() {
  const scope: Scope = useStudio(s => (s.view.inspector === 'selection' ? 'selection' : 'project'));
  const kind = useStudio(s => s.selection.kind);
  const setView = useStudio(s => s.setView);
  return (
    <Segmented
      value={scope}
      options={{
        selection: <ScopeName tone={kind} name={SELECTION_NAMES[kind]} />,
        project: <ScopeName tone="project" name="Whole project" />,
      }}
      onChange={next => setView({ inspector: next === 'selection' ? 'selection' : 'physics' })}
    />
  );
}

function ScopeName({ tone, name }: { tone: Selection['kind'] | 'project'; name: string }) {
  return (
    <span className={`scope-name for-${tone}`}>
      <i />
      {name}
    </span>
  );
}
