/* the toolbar's selected-keys group: how many, ease presets, copy and delete */
import { studio } from '../../store.ts';
import type { EasePreset } from '../../model/ease.ts';

/** [ease, button label, shortcut, the key shape it gives (as drawn on the tracks)] */
const EASE_BUTTONS = [
  ['easy', 'Easy ease', 'F9', 'ease'],
  ['in', 'In', '⇧F9', 'ease'],
  ['out', 'Out', '⌃⇧F9', 'ease'],
  ['linear', 'Linear', '', 'lin'],
  ['hold', 'Hold', '', 'hold'],
] satisfies [EasePreset | 'hold', string, string, string][];

export function KeyBar({ selectedKeyIds }: { selectedKeyIds: string[] }) {
  return (
    <div className="keybar">
      <span className="cnt">
        {selectedKeyIds.length} {selectedKeyIds.length > 1 ? 'keys' : 'key'}
      </span>
      <div className="seg small">
        {EASE_BUTTONS.map(([ease, label, shortcut, shape]) => (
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
