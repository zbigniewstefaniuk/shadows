import { NumberField } from '@base-ui/react/number-field';
import { Checkbox } from '@base-ui/react/checkbox';
import { useStudio, usePlay, playState, useProject } from '../../store.ts';
import { paramSpec, sceneDefaults } from '../../model/project.ts';
import { tBar } from '../../model/song.ts';
import type { BoolSpec, ColorSpec, Key, ParamSpec, ParamValue, Scene, SelectSpec, Variant } from '../../model/types.ts';
import { Check } from './icons.tsx';
import { KeyframeNav } from './KeyframeNav.tsx';
import { numberFormat } from './numberFormat.ts';
import { Popup } from './Popup.tsx';
import { Slider } from './Slider.tsx';

interface ParamRowProps {
  path: string;
  label?: string;
  override?: ParamSpec;
}

export function ParamRow(props: ParamRowProps) {
  const animated = useProject(p => {
    const keys = p.anim[props.path];
    return !!(keys && keys.length);
  });
  return animated ? <AnimatedRow {...props} /> : <StaticRow {...props} />;
}

function StaticRow({ path, label, override }: ParamRowProps) {
  const value = useStudio(s => s.valueAt(path, 0));
  return <RowBody path={path} label={label} override={override} value={value} t={null} keys={null} />;
}

function AnimatedRow({ path, label, override }: ParamRowProps) {
  const t = usePlay(s => (s.playing ? Math.floor(s.t * 8) / 8 : s.t));
  const keys = useProject(p => p.anim[path]);
  const value = useStudio(s => s.valueAt(path, t));
  return <RowBody path={path} label={label} override={override} value={value} t={t} keys={keys} />;
}

const DEFAULTS = new Map<Variant, Scene>();
function defaultFor(path: string, spec: ParamSpec, variant: Variant): ParamValue {
  if (path.includes('.') || path.includes(':')) return spec.def;
  let d = DEFAULTS.get(variant);
  if (!d) DEFAULTS.set(variant, (d = sceneDefaults(variant)));
  return path in d ? d[path] : spec.def;
}
const differs = (v: ParamValue, def: ParamValue, spec: ParamSpec) =>
  spec.type === 'num' && typeof v === 'number' && typeof def === 'number'
    ? Math.abs(v - def) > spec.step / 2
    : String(v).toLowerCase() !== String(def).toLowerCase();

const ScrubCursor = () => (
  <NumberField.ScrubAreaCursor className="scrubcursor">
    <svg viewBox="0 0 20 12">
      <path d="M1 6h18M5 2L1 6l4 4M15 2l4 4-4 4" />
    </svg>
  </NumberField.ScrubAreaCursor>
);

function RowBody({
  path,
  label,
  override,
  value,
  t: animatedT,
  keys,
}: ParamRowProps & { value: ParamValue; t: number | null; keys: Key[] | null | undefined }) {
  const spec = override || paramSpec(path);
  const setParam = useStudio(s => s.setParam);
  const setFocus = useStudio(s => s.setFocusParam);
  const focus = useStudio(s => s.focusParam);
  const variant = useProject(p => p.variant);
  if (!spec) return null;
  const now = () => animatedT ?? playState().t;
  const set = (v: ParamValue) => setParam(path, v, now());
  const keyList = keys && keys.length ? keys : null;
  const animated = !!keyList;
  const def = defaultFor(path, spec, variant);
  const changed = !path.includes(':') && !animated && differs(value, def, spec);
  const rowClass =
    'row' + (animated ? ' animated' : '') + (focus === path && animated ? ' focus' : '') + (changed ? ' changed' : '');
  const name = label || spec.label;
  const focusIfAnimated = () => {
    if (animated) setFocus(path);
  };
  const nav = spec.anim ? <KeyframeNav path={path} keys={keyList} bar={tBar(animatedT ?? 0)} now={now} /> : <span />;
  if (spec.type === 'num') {
    const num = typeof value === 'number' ? value : spec.def;
    return (
      <NumberField.Root
        className={rowClass}
        value={num}
        min={spec.min}
        max={spec.max}
        step={spec.step}
        largeStep={spec.step * 10}
        format={numberFormat(spec.step)}
        onValueChange={v => {
          if (v != null && Number.isFinite(v)) set(v);
        }}
      >
        <NumberField.ScrubArea
          className="lab scrub"
          direction="horizontal"
          pixelSensitivity={2}
          title={(spec.help ? spec.help + '\n' : '') + 'Drag to scrub · double-click to reset'}
        >
          <span onDoubleClick={() => set(def)} onClick={focusIfAnimated}>
            {name}
          </span>
          <ScrubCursor />
        </NumberField.ScrubArea>
        <div className="ctl">
          <Slider value={num} min={spec.min} max={spec.max} step={spec.step} onChange={set} />
          <NumberField.Group className="numgroup">
            <NumberField.Input className="num" />
          </NumberField.Group>
          <span className="unit">{spec.unit || ''}</span>
        </div>
        {nav}
      </NumberField.Root>
    );
  }
  return (
    <div className={rowClass} title={(spec.help ? spec.help + '\n' : '') + 'Double-click the name to reset'}>
      <div className="lab static" onClick={focusIfAnimated} onDoubleClick={() => set(def)}>
        {name}
      </div>
      <div className="ctl">
        <ValueControl spec={spec} value={value} onChange={set} />
      </div>
      {nav}
    </div>
  );
}

function ValueControl({
  spec,
  value,
  onChange,
}: {
  spec: SelectSpec | ColorSpec | BoolSpec;
  value: ParamValue;
  onChange: (v: ParamValue) => void;
}) {
  if (spec.type === 'select') return <Popup value={String(value)} options={spec.options} onChange={onChange} />;
  if (spec.type === 'color')
    return (
      <>
        <input type="color" className="well" value={String(value)} onChange={e => onChange(e.target.value)} />
        <span className="hex">{String(value)}</span>
      </>
    );
  return (
    <Checkbox.Root className="bcheck" checked={!!value} onCheckedChange={checked => onChange(!!checked)}>
      <Checkbox.Indicator className="bcheck-ind">
        <Check />
      </Checkbox.Indicator>
    </Checkbox.Root>
  );
}
