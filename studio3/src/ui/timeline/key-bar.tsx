import { studio, playState, useStudio } from '../../store.ts';
import type { EasePreset } from '../../model/ease.ts';
import { useSelectedKeyIds } from './use-timeline-state.ts';

const EASE_BUTTONS = [
  { preset: 'easy', label: 'Easy ease', shortcut: 'F9', shape: 'ease' },
  { preset: 'in', label: 'In', shortcut: '⇧F9', shape: 'ease' },
  { preset: 'out', label: 'Out', shortcut: '⌃⇧F9', shape: 'ease' },
  { preset: 'linear', label: 'Linear', shortcut: '', shape: 'lin' },
  { preset: 'hold', label: 'Hold', shortcut: '', shape: 'hold' },
] satisfies { preset: EasePreset | 'hold'; label: string; shortcut: string; shape: string }[];

export function PasteButton() {
  const count = useStudio(s => s.keyClipboard?.length ?? 0);
  if (!count) return null;
  return (
    <button
      className="tb"
      title={`Paste ${count} ${count > 1 ? 'keys' : 'key'} at the playhead (Ctrl+V)`}
      onClick={() => studio().pasteKeys(playState().t)}
    >
      Paste {count}
    </button>
  );
}

export function KeyBar() {
  const selectedKeyIds = useSelectedKeyIds();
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
        <button
          title="Smooth through: speeds from the neighbouring keys"
          onClick={() => studio().smoothKeys(selectedKeyIds)}
        >
          <i className="kshape smooth" aria-hidden />
          Smooth
        </button>
      </div>
      <button className="tb" title="Cut keys (Ctrl+X)" onClick={() => studio().cutKeys(selectedKeyIds)}>
        Cut
      </button>
      <button className="tb" title="Copy keys (Ctrl+C)" onClick={() => studio().copyKeys(selectedKeyIds)}>
        Copy
      </button>
      <PasteButton />
      <button
        className="tb"
        title="Duplicate right after (Ctrl+D)"
        onClick={() => studio().duplicateKeys(selectedKeyIds)}
      >
        Duplicate
      </button>
      <button className="tb" title="Delete keys (Del)" onClick={() => studio().deleteKeys(selectedKeyIds)}>
        Delete
      </button>
    </div>
  );
}
