import { toggleKeying } from '../../app/shortcuts.ts';
import { studio, useStudio } from '../../store.ts';

export function AutoKeyButton() {
  const keying = useStudio(s => s.view.keying);
  return (
    <button
      className={`autokey ${keying}`}
      aria-pressed={keying === 'auto'}
      title={
        keying === 'auto'
          ? 'Auto-key is on: every change adds a keyframe at the playhead (Shift+K turns it off)'
          : 'Auto-key: let every change add a keyframe at the playhead (Shift+K)'
      }
      onClick={() => toggleKeying(studio())}
    >
      <i />
      Auto-key
    </button>
  );
}
