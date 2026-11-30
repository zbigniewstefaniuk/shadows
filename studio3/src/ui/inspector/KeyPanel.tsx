import { useStudio, useProject, findKey } from '../../store.ts';
import { Section } from '../controls/Section.tsx';
import { Popup } from '../controls/Popup.tsx';
import { paramSpec } from '../../model/project.ts';
import { EASES, type EasePreset } from '../../model/ease.ts';
import { fmtBar, barT, BAR_END, fmt } from '../../model/song.ts';
import { setPlaying, seek } from '../../runtime.ts';
import type { Key } from '../../model/types.ts';
import { NumRow } from './NumRow.tsx';
import { EasePreview } from './EasePreview.tsx';

const EASE_BUTTONS: { preset: EasePreset | 'hold'; label: string; shortcut: string }[] = [
  { preset: 'easy', label: 'Easy ease', shortcut: 'F9' },
  { preset: 'in', label: 'Ease in', shortcut: 'Shift+F9' },
  { preset: 'out', label: 'Ease out', shortcut: 'Ctrl+Shift+F9' },
  { preset: 'smooth', label: 'Smooth', shortcut: '' },
  { preset: 'linear', label: 'Linear', shortcut: '' },
  { preset: 'hold', label: 'Hold', shortcut: '' },
];

function easeNameOf(k: Key): EasePreset | 'hold' | 'custom' {
  if (k.interp === 'hold') return 'hold';
  if (k.interp === 'linear') return 'linear';
  return (
    (Object.entries(EASES) as [EasePreset, (typeof EASES)[EasePreset]][]).find(
      ([, e]) => Math.abs(e.o - k.o) < 0.01 && Math.abs(e.i - k.i) < 0.01,
    ) || ['custom']
  )[0];
}

export function KeyPanel({ ids }: { ids: string[] }) {
  const project = useProject(p => p);
  const setKeyFields = useStudio(s => s.setKeyFields);
  const setKeysEase = useStudio(s => s.setKeysEase);
  const deleteKeys = useStudio(s => s.deleteKeys);
  const nudgeKeys = useStudio(s => s.nudgeKeys);
  const copyKeys = useStudio(s => s.copyKeys);
  const items = (ids || []).map(id => findKey(project, id)).filter(f => f !== null);
  if (!items.length)
    return (
      <div className="empty">
        Select keyframes in the timeline: click a diamond, Shift-click to add, or drag a box around several.
      </div>
    );
  const keyIds = items.map(x => x.k.id);
  const actions = (
    <>
      <div className="btnrow">
        {EASE_BUTTONS.map(({ preset, label, shortcut }) => (
          <button
            key={preset}
            className="pill"
            title={shortcut ? `${label} (${shortcut})` : label}
            onClick={() => setKeysEase(keyIds, preset)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="btnrow">
        <button className="pill" title="Move one beat earlier (Alt+←)" onClick={() => nudgeKeys(keyIds, -0.25)}>
          ← beat
        </button>
        <button className="pill" title="Move one beat later (Alt+→)" onClick={() => nudgeKeys(keyIds, 0.25)}>
          beat →
        </button>
        <button
          className="pill"
          title="Copy (Ctrl+C), then paste at the playhead with Ctrl+V"
          onClick={() => copyKeys(keyIds)}
        >
          Copy
        </button>
        <button className="pill danger" onClick={() => deleteKeys(keyIds)}>
          Delete
        </button>
      </div>
    </>
  );
  if (items.length > 1) {
    const params = [...new Set(items.map(x => paramSpec(x.path)?.label || x.path))];
    return (
      <Section title={`${items.length} keyframes`}>
        <p className="help">
          {params.join(' · ')}
          <br />
          Drag them together in the graph or the Animation lane; Shift locks the axis, Alt ignores snapping.
        </p>
        {actions}
      </Section>
    );
  }
  const { path, k } = items[0];
  const spec = paramSpec(path);
  const id = k.id;
  const easeName = easeNameOf(k);
  return (
    <Section title={`Keyframe · ${spec ? spec.label : path}`}>
      <NumRow
        label="Time (bar)"
        unit="bar"
        value={k.t + 1}
        min={0}
        max={BAR_END + 1}
        step={0.25}
        onChange={v => setKeyFields(id, { t: v - 1 }, 'kt' + id)}
        help={`${fmt(barT(k.t))} · bar ${fmtBar(k.t)}`}
      />
      {spec && spec.type === 'num' && (
        <NumRow
          label="Value"
          unit={spec.unit}
          value={k.v}
          min={spec.min}
          max={spec.max}
          step={spec.step}
          onChange={v => setKeyFields(id, { v }, 'kv' + id)}
        />
      )}
      <div className="row">
        <div className="lab static">Interpolation</div>
        <div className="ctl">
          <Popup
            value={easeName}
            options={{
              ...Object.fromEntries(Object.entries(EASES).map(([n, e]) => [n, e.label])),
              hold: 'Hold',
              ...(easeName === 'custom' ? { custom: 'Custom' } : {}),
            }}
            onChange={v => {
              if (v === 'hold') setKeyFields(id, { interp: 'hold' });
              else if (v === 'linear') setKeyFields(id, { interp: 'linear', o: 0, i: 0 });
              else if (v !== 'custom') setKeyFields(id, { interp: 'ease', o: EASES[v].o, i: EASES[v].i });
            }}
          />
        </div>
        <span />
      </div>
      <div className="row">
        <div className="lab static">Shape</div>
        <div className="ctl">
          <EasePreview o={k.o} i={k.i} interp={k.interp} />
        </div>
        <span />
      </div>
      <NumRow
        label="Ease out"
        unit="%"
        value={Math.round(k.o * 100)}
        min={0}
        max={100}
        step={1}
        onChange={v => setKeyFields(id, { interp: 'ease', o: v / 100 }, 'ko' + id)}
        help="How gently the value leaves this key (influence) — or drag the blue handle in the graph."
      />
      <NumRow
        label="Ease in"
        unit="%"
        value={Math.round(k.i * 100)}
        min={0}
        max={100}
        step={1}
        onChange={v => setKeyFields(id, { i: v / 100 }, 'ki' + id)}
        help="How gently the value arrives at this key (influence)."
      />
      <div className="btnrow">
        <button
          className="pill"
          onClick={() => {
            setPlaying(false);
            seek(barT(k.t));
          }}
        >
          Go to key
        </button>
      </div>
      {actions}
    </Section>
  );
}
