/* the toolbar's selected-keys group: how many, ease presets, copy and delete */
import { studio } from '../../store.ts';
import type { EasePreset } from '../../model/ease.ts';

/** [ease, button label, shortcut] */
const EASE_BUTTONS = [
  ['easy', 'Easy ease', 'F9'],
  ['in', 'In', '⇧F9'],
  ['out', 'Out', '⌃⇧F9'],
  ['linear', 'Linear', ''],
  ['hold', 'Hold', ''],
] satisfies [EasePreset | 'hold', string, string][];

export function KeyBar({ selectedKeyIds }: { selectedKeyIds: string[] }) {
  return (
    <div className="keybar">
      <span className="cnt">
        {selectedKeyIds.length} {selectedKeyIds.length > 1 ? 'keys' : 'key'}
      </span>
      <div className="seg small">
        {EASE_BUTTONS.map(([ease, label, shortcut]) => (
          <button
            key={ease}
            title={`${label}${shortcut ? ' (' + shortcut + ')' : ''}`}
            onClick={() => studio().setKeysEase(selectedKeyIds, ease)}
          >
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
