/* One inspector row for any parameter path: label, the control its spec asks for, and keyframe buttons. */
import { NumberField } from '@base-ui/react/number-field';
import { Checkbox } from '@base-ui/react/checkbox';
import { useStudio, usePlay, playState, useProject } from '../../store.ts';
import { paramSpec } from '../../model/project.ts';
import { tBar } from '../../model/song.ts';
import type { BoolSpec, ColorSpec, Key, ParamSpec, ParamValue, SelectSpec } from '../../model/types.ts';
import { Check } from './icons.tsx';
import { KeyframeNav } from './KeyframeNav.tsx';
import { numberFormat } from './numberFormat.ts';
import { Popup } from './Popup.tsx';
import { Slider } from './Slider.tsx';

export interface ParamRowProps {
  /** scene param, motion ('motion.rotY') or emitter param ('em:<id>.<key>') */
  path: string;
  label?: string;
  /** a spec to use instead of the parameter's own */
  override?: ParamSpec;
}

/* one inspector row for any parameter path.
   Numbers: the label is a scrub area (drag it like in Motion / Final Cut), plus slider and field. */
export function ParamRow(props: ParamRowProps) {
  const animated = useProject(p => {
    const keys = p.anim[props.path];
    return !!(keys && keys.length);
  });
  return animated ? <AnimatedRow {...props} /> : <StaticRow {...props} />;
}

/* rows without keyframes don't depend on time: they never re-render while you scrub or play */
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
  const setParam = useStudio(s => s.setParam),
    setFocus = useStudio(s => s.setFocusParam),
    focus = useStudio(s => s.focusParam);
  if (!spec) return null;
  const now = () => animatedT ?? playState().t; // static rows read the playhead only when clicked
  const set = (v: ParamValue) => setParam(path, v, now());
  const keyList = keys && keys.length ? keys : null,
    animated = !!keyList;
  const rowClass = 'row' + (animated ? ' animated' : '') + (focus === path && animated ? ' focus' : '');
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
          <span onDoubleClick={() => set(spec.def)} onClick={focusIfAnimated}>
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
    <div className={rowClass} title={spec.help || ''}>
      <div className="lab static" onClick={focusIfAnimated}>
        {name}
      </div>
      <div className="ctl">
        <ValueControl spec={spec} value={value} onChange={set} />
      </div>
      {nav}
    </div>
  );
}

/* the control of a non-numeric param: a pop-up for choices, a colour well, else a checkbox */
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
