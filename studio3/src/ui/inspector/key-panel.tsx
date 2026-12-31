import { useStudio, useProject, findKey, playState, studio } from '../../store.ts';
import { keySecond } from '../../store/key-time.ts';
import { Section } from '../controls/section.tsx';
import { Popup } from '../controls/popup.tsx';
import { Segmented } from '../controls/segmented.tsx';
import { paramSpec } from '../../model/project.ts';
import { EASES, type EasePreset } from '../../model/ease.ts';
import { fmtBar, barT, BAR_START, BAR_END, fmt } from '../../model/song.ts';
import { setPlaying, seek } from '../../runtime.ts';
import type { Key, NumSpec } from '../../model/types.ts';
import { NumRow } from './num-row.tsx';
import { EasePreview } from './ease-preview.tsx';

type InterpChoice = EasePreset | 'hold' | 'custom';
type Linking = 'linked' | 'split';

const EASE_BUTTONS: { preset: EasePreset | 'hold'; label: string; shortcut: string }[] = [
  { preset: 'easy', label: 'Easy ease', shortcut: 'F9' },
  { preset: 'in', label: 'Ease in', shortcut: 'Shift+F9' },
  { preset: 'out', label: 'Ease out', shortcut: 'Ctrl+Shift+F9' },
  { preset: 'linear', label: 'Linear', shortcut: '' },
  { preset: 'hold', label: 'Hold', shortcut: '' },
];
const SPEED_RANGE_FACTOR = 4;
const FALLBACK_SPEED_LIMIT = 1000;
const BEAT_IN_BARS = 0.25;
const DEFAULT_INFLUENCE_PERCENT = 33;

function interpOf(k: Key): InterpChoice {
  if (k.interp === 'hold') return 'hold';
  if (k.interp === 'linear') return 'linear';
  if (k.speedIn || k.speedOut) return 'custom';
  return (
    (Object.entries(EASES) as [EasePreset, (typeof EASES)[EasePreset]][]).find(
      ([, e]) => Math.abs(e.o - k.o) < 0.01 && Math.abs(e.i - k.i) < 0.01,
    ) || ['custom']
  )[0];
}

function shared<T>(values: T[]): T | null {
  return values.every(value => value === values[0]) ? values[0] : null;
}

const speedLimit = (spec: NumSpec | null) => (spec ? (spec.max - spec.min) * SPEED_RANGE_FACTOR : FALLBACK_SPEED_LIMIT);

function KeyActions({ keyIds }: { keyIds: string[] }) {
  const hasClipboard = useStudio(s => !!s.keyClipboard);
  return (
    <>
      <div className="btnrow">
        {EASE_BUTTONS.map(({ preset, label, shortcut }) => (
          <button
            key={preset}
            className="pill"
            title={shortcut ? `${label} (${shortcut})` : label}
            onClick={() => studio().setKeysEase(keyIds, preset)}
          >
            {label}
          </button>
        ))}
        <button
          className="pill"
          title="Speeds from the neighbouring keys, so the motion flows through without overshooting"
          onClick={() => studio().smoothKeys(keyIds)}
        >
          Smooth through
        </button>
      </div>
      <div className="btnrow">
        <button className="pill" title="Cut (Ctrl+X)" onClick={() => studio().cutKeys(keyIds)}>
          Cut
        </button>
        <button className="pill" title="Copy (Ctrl+C)" onClick={() => studio().copyKeys(keyIds)}>
          Copy
        </button>
        <button
          className="pill"
          title="Paste at the playhead (Ctrl+V)"
          disabled={!hasClipboard}
          onClick={() => studio().pasteKeys(playState().t)}
        >
          Paste
        </button>
        <button className="pill" title="Duplicate right after (Ctrl+D)" onClick={() => studio().duplicateKeys(keyIds)}>
          Duplicate
        </button>
        <button
          className="pill"
          title="One beat earlier (Alt+←)"
          onClick={() => studio().nudgeKeys(keyIds, -BEAT_IN_BARS)}
        >
          ← beat
        </button>
        <button
          className="pill"
          title="One beat later (Alt+→)"
          onClick={() => studio().nudgeKeys(keyIds, BEAT_IN_BARS)}
        >
          beat →
        </button>
        <button className="pill danger" title="Delete (Del)" onClick={() => studio().deleteKeys(keyIds)}>
          Delete
        </button>
      </div>
    </>
  );
}

function CurveFields({ keys, spec, tag }: { keys: Key[]; spec: NumSpec | null; tag: string }) {
  const setKeysFields = useStudio(s => s.setKeysFields);
  const ids = keys.map(k => k.id);
  const limit = speedLimit(spec);
  const unit = spec ? `${spec.unit}/bar` : '/bar';
  const step = spec ? spec.step : 0.01;
  const influenceOut = shared(keys.map(k => Math.round(k.o * 100)));
  const influenceIn = shared(keys.map(k => Math.round(k.i * 100)));
  const speedOut = shared(keys.map(k => k.speedOut ?? 0));
  const speedIn = shared(keys.map(k => k.speedIn ?? 0));
  const linking = shared(keys.map((k): Linking => (k.broken ? 'split' : 'linked')));
  const setSpeed = (side: 'in' | 'out', value: number) =>
    setKeysFields(
      ids,
      linking !== 'split'
        ? { interp: 'ease', speedIn: value, speedOut: value }
        : side === 'out'
          ? { interp: 'ease', speedOut: value }
          : { interp: 'ease', speedIn: value },
      tag + 'speed' + side,
    );
  return (
    <>
      <NumRow
        label="Leaving"
        unit="%"
        value={influenceOut ?? DEFAULT_INFLUENCE_PERCENT}
        min={0}
        max={100}
        step={1}
        onChange={v => setKeysFields(ids, { interp: 'ease', o: v / 100 }, tag + 'o')}
        help="How long the value takes to leave the key: the length of its outgoing handle."
      />
      <NumRow
        label="Arriving"
        unit="%"
        value={influenceIn ?? DEFAULT_INFLUENCE_PERCENT}
        min={0}
        max={100}
        step={1}
        onChange={v => setKeysFields(ids, { interp: 'ease', i: v / 100 }, tag + 'i')}
        help="How long the value takes to arrive: the length of its incoming handle."
      />
      <NumRow
        label="Speed out"
        unit={unit}
        value={speedOut ?? 0}
        min={-limit}
        max={limit}
        step={step}
        onChange={v => setSpeed('out', v)}
        help="How fast the value is moving as it leaves the key (0 = it starts from a stop)."
      />
      <NumRow
        label="Speed in"
        unit={unit}
        value={speedIn ?? 0}
        min={-limit}
        max={limit}
        step={step}
        onChange={v => setSpeed('in', v)}
        help="How fast the value is moving as it reaches the key (0 = it arrives at a stop)."
      />
      <div className="row">
        <div className="lab static">Handles</div>
        <div className="ctl">
          <Segmented<Linking>
            small
            value={linking ?? 'linked'}
            options={{ linked: 'Linked', split: 'Split' }}
            onChange={v => setKeysFields(ids, { broken: v === 'split' }, null)}
          />
        </div>
        <span />
      </div>
    </>
  );
}

export function KeyPanel({ ids }: { ids: string[] }) {
  const project = useProject(p => p);
  const setKeyFields = useStudio(s => s.setKeyFields);
  const setKeysEase = useStudio(s => s.setKeysEase);
  const items = (ids || []).map(id => findKey(project, id)).filter(f => f !== null);
  if (!items.length)
    return (
      <div className="empty">
        Select keyframes in the timeline: click a key, Shift-click to add, Ctrl-click to toggle, or drag a box.
      </div>
    );
  const keyIds = items.map(x => x.k.id);
  const keys = items.map(x => x.k);
  const paths = [...new Set(items.map(x => x.path))];
  const firstSpec = paramSpec(paths[0]);
  const numSpec = paths.length === 1 && firstSpec && firstSpec.type === 'num' ? firstSpec : null;
  const interpOptions = {
    ...Object.fromEntries(Object.entries(EASES).map(([n, e]) => [n, e.label])),
    hold: 'Hold',
  };
  if (items.length > 1)
    return (
      <Section title={`${items.length} keyframes`}>
        <p className="help">{paths.map(path => paramSpec(path)?.label || path).join(' · ')}</p>
        <div className="row">
          <div className="lab static">Interpolation</div>
          <div className="ctl">
            <Popup
              value={shared(keys.map(interpOf)) ?? 'custom'}
              options={{ ...interpOptions, custom: 'Mixed or custom' }}
              onChange={v => {
                if (v !== 'custom') setKeysEase(keyIds, v);
              }}
            />
          </div>
          <span />
        </div>
        <CurveFields keys={keys} spec={numSpec} tag={'many' + keyIds[0]} />
        <KeyActions keyIds={keyIds} />
      </Section>
    );
  const { path, k } = items[0];
  const spec = paramSpec(path);
  const id = k.id;
  const choice = interpOf(k);
  return (
    <Section title={`Keyframe · ${spec ? spec.label : path}`}>
      <NumRow
        label="Time (bar)"
        unit="bar"
        value={k.t + 1}
        min={BAR_START + 1}
        max={BAR_END + 1}
        step={BEAT_IN_BARS}
        onChange={v => setKeyFields(id, { t: Math.min(BAR_END, Math.max(BAR_START, v - 1)) }, 'kt' + id)}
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
            value={choice}
            options={{ ...interpOptions, ...(choice === 'custom' ? { custom: 'Custom curve' } : {}) }}
            onChange={v => {
              if (v !== 'custom') setKeysEase([id], v);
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
      {k.interp === 'ease' && (
        <CurveFields keys={[k]} spec={spec && spec.type === 'num' ? spec : null} tag={'one' + id} />
      )}
      <div className="btnrow">
        <button
          className="pill"
          onClick={() => {
            setPlaying(false);
            seek(keySecond(project, path, k.t));
          }}
        >
          Go to key
        </button>
      </div>
      <KeyActions keyIds={keyIds} />
    </Section>
  );
}
