import { studio } from '../../store.ts';
import type { EasePreset } from '../../model/ease.ts';

const EASE_BUTTONS = [
  { preset: 'easy', label: 'Easy ease', shortcut: 'F9', shape: 'ease' },
  { preset: 'in', label: 'In', shortcut: '⇧F9', shape: 'ease' },
  { preset: 'out', label: 'Out', shortcut: '⌃⇧F9', shape: 'ease' },
  { preset: 'linear', label: 'Linear', shortcut: '', shape: 'lin' },
  { preset: 'hold', label: 'Hold', shortcut: '', shape: 'hold' },
] satisfies { preset: EasePreset | 'hold'; label: string; shortcut: string; shape: string }[];

export function KeyBar({ selectedKeyIds }: { selectedKeyIds: string[] }) {
  return (
    <div className="keybar">
      <span className="cnt">
        {selectedKeyIds.length} {selectedKeyIds.length > 1 ? 'keys' : 'key'}
      </span>
      <div className="seg small">
        {EASE_BUTTONS.map(({ preset: ease, label, shortcut, shape }) => (
          <button
            key={ease}
            title={`${label}${shortcut ? ' (' + shortcut + ')' : ''}`}
            onClick={() => studio().setKeysEase(selectedKeyIds, ease)}
          >
            <i className={'kshape ' + shape} aria-hidden />
            {label}
          </button>
        ))}
      </div>
      <button className="tb" title="Copy keys (Ctrl+C)" onClick={() => studio().copyKeys(selectedKeyIds)}>
        Copy
      </button>
      <button className="tb" title="Delete keys (Del)" onClick={() => studio().deleteKeys(selectedKeyIds)}>
        Delete
      </button>
    </div>
  );
}
