/* Studio controls built on Base UI primitives (accessible, keyboard-friendly), styled in the app's macOS look. */
import { useRef, useEffect, type CSSProperties, type ReactNode, type PointerEvent } from 'react';
import { Slider as BSlider } from '@base-ui/react/slider';
import { NumberField } from '@base-ui/react/number-field';
import { Select } from '@base-ui/react/select';
import { ToggleGroup } from '@base-ui/react/toggle-group';
import { Toggle } from '@base-ui/react/toggle';
import { Collapsible } from '@base-ui/react/collapsible';
import { Menu } from '@base-ui/react/menu';
import { Checkbox } from '@base-ui/react/checkbox';
import { useStudio, usePlay, playState, useProject } from '../store.ts';
import { paramSpec } from '../model/project.ts';
import { tBar, barT } from '../model/song.ts';
import { seek } from '../runtime.ts';
import type { Key, ParamSpec, ParamValue } from '../model/types.ts';

export const I = {
  // small SF-Symbols-like glyphs
  play: 'M4 2.5v11l9-5.5z',
  pause: 'M4 2.5h3v11H4zM9 2.5h3v11H9z',
  back: 'M3 3h1.6v10H3zM14 3v10L6 8z',
  fwd: 'M11.4 3H13v10h-1.4zM2 3v10l8-5z',
  stepb: 'M12 3v10L5 8zM4 3v10',
  stepf: 'M4 3v10l7-5zM12 3v10',
  undo: 'M6 3L2 7l4 4V8.2c3.5 0 6 .9 7.5 4 .1-4-2.2-6.6-7.5-6.6z',
  redo: 'M10 3l4 4-4 4V8.2c-3.5 0-6 .9-7.5 4C2.4 8.2 4.7 5.6 10 5.6z',
  side: 'M2 3h12v10H2zM3.3 4.3v7.4h3V4.3z',
  sideR: 'M2 3h12v10H2zM9.7 4.3v7.4h3V4.3z',
  plus: 'M7.3 2.5h1.4v4.8h4.8v1.4H8.7v4.8H7.3V8.7H2.5V7.3h4.8z',
  chev: 'M3 5.5l5 5 5-5',
  render: 'M2 4h9v8H2zM12 6.5l3-2v7l-3-2z',
  sparkle: 'M8 1l1.6 4.4L14 7l-4.4 1.6L8 13l-1.6-4.4L2 7l4.4-1.6z',
  shape: 'M8 2l6 6-6 6-6-6z',
};
export const Icon = ({ d, size = 16, style }: { d: string; size?: number; style?: CSSProperties }) => (
  <svg className="icon" viewBox="0 0 16 16" width={size} height={size} style={style}>
    <path d={d} />
  </svg>
);
const Check = () => (
  <svg viewBox="0 0 12 12" className="chk">
    <path d="M2 6.5l2.5 2.5L10 3.5" />
  </svg>
);
const fracDigits = (step: number) => (step >= 1 ? 0 : step >= 0.1 ? 1 : 2);
/* one shared format object per precision: a new object every render makes Base UI rebuild its number formatter */
const FORMATS: Intl.NumberFormatOptions[] = [0, 1, 2].map(d => ({
  minimumFractionDigits: d,
  maximumFractionDigits: d,
  useGrouping: false,
}));
const numFormat = (step: number) => FORMATS[fracDigits(step)];

/* disclosure group */
export function Section({
  title,
  children,
  initiallyOpen = true,
  right = null,
}: {
  title: ReactNode;
  children: ReactNode;
  initiallyOpen?: boolean;
  right?: ReactNode;
}) {
  return (
    <Collapsible.Root className="section" defaultOpen={initiallyOpen}>
      <Collapsible.Trigger className="sh">
        <svg className="chev" viewBox="0 0 16 16">
          <path d={I.chev} fill="none" stroke="currentColor" strokeWidth="1.8" />
        </svg>
        <span className="sh-title">{title}</span>
        {right}
      </Collapsible.Trigger>
      <Collapsible.Panel className="sb">{children}</Collapsible.Panel>
    </Collapsible.Root>
  );
}
/* segmented control (single choice) */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  small,
}: {
  value: T;
  options: Record<T, ReactNode>;
  onChange: (v: T) => void;
  small?: boolean;
}) {
  return (
    <ToggleGroup
      className={'seg' + (small ? ' small' : '')}
      value={[value]}
      onValueChange={vals => {
        const v = vals.find(x => x !== value);
        if (v != null) onChange(v as T);
      }}
    >
      {(Object.entries(options) as [T, ReactNode][]).map(([k, l]) => (
        <Toggle key={k} value={k} className="segbtn">
          {l}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}
/** a pop-up option: its label, or anything with a label (camera presets, looks…) */
export type PopupOption = string | { label: string };
export type PopupGroup = readonly [label: string, options: Record<string, PopupOption>];
const labelOf = (v: PopupOption) => (typeof v === 'string' ? v : v.label);
/* pop-up button (macOS: the menu opens over the button, aligned to the chosen item) */
export function Popup<T extends string>({
  value,
  options,
  onChange,
  groups,
}: {
  value: T;
  onChange: (v: T) => void;
} & (
  | { options: Partial<Record<T, PopupOption>>; groups?: undefined }
  | { groups: PopupGroup[]; options?: undefined }
)) {
  const entries = (groups ? groups.flatMap(([, o]) => Object.entries(o)) : Object.entries(options ?? {})) as [
    string,
    PopupOption,
  ][];
  const items = entries.map(([k, v]) => ({ value: k, label: labelOf(v) }));
  const item = ([k, v]: [string, PopupOption]) => (
    <Select.Item key={k} value={k} className="bsel-item">
      <Select.ItemIndicator className="bsel-check">
        <Check />
      </Select.ItemIndicator>
      <Select.ItemText>{labelOf(v)}</Select.ItemText>
    </Select.Item>
  );
  return (
    <Select.Root
      value={value as string}
      items={items}
      onValueChange={v => {
        if (v != null && v !== value) onChange(v as T);
      }}
    >
      <Select.Trigger className="pop">
        <Select.Value className="pop-val" />
        <Select.Icon className="pop-icon">
          <svg viewBox="0 0 8 12">
            <path d="M1 4l3-3 3 3M1 8l3 3 3-3" />
          </svg>
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner className="bsel-pos" sideOffset={4}>
          <Select.Popup className="bsel-pop">
            <Select.List>
              {groups
                ? groups.map(([label, o]) => (
                    <Select.Group key={label}>
                      <Select.GroupLabel className="bsel-glabel">{label}</Select.GroupLabel>
                      {Object.entries(o).map(item)}
                    </Select.Group>
                  ))
                : entries.map(item)}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}
export function Slider({
  value,
  min,
  max,
  step,
  onChange,
  onCommit,
}: {
  value: number | null | undefined;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  onCommit?: () => void;
}) {
  return (
    <BSlider.Root
      className="slider"
      value={value ?? min}
      min={min}
      max={max}
      step={step}
      onValueChange={v => onChange(Array.isArray(v) ? v[0] : v)}
      onValueCommitted={() => onCommit?.()}
    >
      <BSlider.Control className="sl-control">
        <BSlider.Track className="trk">
          <BSlider.Indicator className="fill" />
          <BSlider.Thumb className="knob" />
        </BSlider.Track>
      </BSlider.Control>
    </BSlider.Root>
  );
}
export function NumField({
  value,
  step,
  min,
  max,
  onChange,
}: {
  value: number | null | undefined;
  step: number;
  min?: number;
  max?: number;
  onChange: (v: number) => void;
}) {
  return (
    <NumberField.Root
      className="numroot"
      value={value ?? null}
      min={min}
      max={max}
      step={step}
      largeStep={step * 10}
      format={numFormat(step)}
      onValueChange={v => {
        if (v != null && Number.isFinite(v)) onChange(v);
      }}
    >
      <NumberField.Group className="numgroup">
        <NumberField.Input className="num" />
      </NumberField.Group>
    </NumberField.Root>
  );
}
const ScrubCursor = () => (
  <NumberField.ScrubAreaCursor className="scrubcursor">
    <svg viewBox="0 0 20 12">
      <path d="M1 6h18M5 2L1 6l4 4M15 2l4 4-4 4" />
    </svg>
  </NumberField.ScrubAreaCursor>
);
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
    const k = p.anim[props.path];
    return !!(k && k.length);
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
function RowBody({
  path,
  label,
  override,
  value,
  t: tAnim,
  keys,
}: ParamRowProps & { value: ParamValue; t: number | null; keys: Key[] | null | undefined }) {
  const spec = override || paramSpec(path);
  const setParam = useStudio(s => s.setParam),
    toggleKey = useStudio(s => s.toggleKey),
    clearKeys = useStudio(s => s.clearKeys),
    setFocus = useStudio(s => s.setFocusParam),
    focus = useStudio(s => s.focusParam);
  if (!spec) return null;
  const t = tAnim ?? 0,
    now = () => tAnim ?? playState().t; // static rows read the playhead only when clicked
  const set = (v: ParamValue) => setParam(path, v, now());
  const tb = tBar(t),
    list = keys && keys.length ? keys : null,
    animated = !!list,
    onKey = !!list && list.some(k => Math.abs(k.t - tb) < 1e-3);
  const prevKey = list ? [...list].reverse().find(k => k.t < tb - 1e-3) : undefined,
    nextKey = list ? list.find(k => k.t > tb + 1e-3) : undefined;
  const rowClass = 'row' + (animated ? ' animated' : '') + (focus === path && animated ? ' focus' : '');
  const name = label || spec.label;
  const nav = spec.anim ? (
    <div className="kfnav">
      <button
        className="kn"
        disabled={!prevKey}
        title="Previous keyframe"
        onClick={() => {
          if (prevKey) {
            seek(barT(prevKey.t));
            setFocus(path);
          }
        }}
      >
        <svg viewBox="0 0 8 10">
          <path d="M7 1L2 5l5 4z" />
        </svg>
      </button>
      <button
        className={'kf' + (animated ? ' anim' : '') + (onKey ? ' on' : '')}
        title={
          animated
            ? (onKey ? 'Remove this keyframe' : 'Add a keyframe here') + ' · Alt-click: remove all keyframes'
            : 'Animate: add a keyframe at the playhead'
        }
        onClick={e => {
          if (e.altKey && animated) clearKeys(path, now());
          else toggleKey(path, now());
          setFocus(path);
        }}
      >
        <svg viewBox="0 0 12 12">
          <path className="d" d="M6 1l5 5-5 5-5-5z" />
        </svg>
      </button>
      <button
        className="kn"
        disabled={!nextKey}
        title="Next keyframe"
        onClick={() => {
          if (nextKey) {
            seek(barT(nextKey.t));
            setFocus(path);
          }
        }}
      >
        <svg viewBox="0 0 8 10">
          <path d="M1 1l5 4-5 4z" />
        </svg>
      </button>
    </div>
  ) : (
    <span />
  );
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
        format={numFormat(spec.step)}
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
          <span
            onDoubleClick={() => set(spec.def)}
            onClick={() => {
              if (animated) setFocus(path);
            }}
          >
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
  let ctl: ReactNode = null;
  if (spec.type === 'select') ctl = <Popup value={String(value)} options={spec.options} onChange={set} />;
  else if (spec.type === 'color')
    ctl = (
      <>
        <input type="color" className="well" value={String(value)} onChange={e => set(e.target.value)} />
        <span className="hex">{String(value)}</span>
      </>
    );
  else
    ctl = (
      <Checkbox.Root className="bcheck" checked={!!value} onCheckedChange={c => set(!!c)}>
        <Checkbox.Indicator className="bcheck-ind">
          <Check />
        </Checkbox.Indicator>
      </Checkbox.Root>
    );
  return (
    <div className={rowClass} title={spec.help || ''}>
      <div
        className="lab static"
        onClick={() => {
          if (animated) setFocus(path);
        }}
      >
        {name}
      </div>
      <div className="ctl">{ctl}</div>
      {nav}
    </div>
  );
}
/** a context-menu entry, or '-' for a separator */
export type MenuEntry =
  | '-'
  | { label: string; onClick?: () => void; danger?: boolean; shortcut?: string; disabled?: boolean };
/* context menu opened from code at the pointer (keyframes): a Base UI Menu anchored to a virtual point */
export function ContextMenu({
  x,
  y,
  items,
  onClose,
}: {
  x: number;
  y: number;
  items: MenuEntry[];
  onClose: () => void;
}) {
  const anchor = { getBoundingClientRect: () => DOMRect.fromRect({ x, y, width: 0, height: 0 }) };
  return (
    <Menu.Root
      open
      onOpenChange={o => {
        if (!o) onClose();
      }}
    >
      <Menu.Portal>
        <Menu.Positioner
          className="cmenu-pos"
          anchor={anchor}
          side="bottom"
          align="start"
          sideOffset={2}
          collisionPadding={8}
        >
          <Menu.Popup className="cmenu">
            {items.map((it, i) =>
              it === '-' ? (
                <div key={i} className="sep" role="separator" />
              ) : (
                <Menu.Item
                  key={i}
                  className={'cm-item' + (it.danger ? ' danger' : '')}
                  disabled={!!it.disabled}
                  onClick={it.onClick}
                >
                  <span>{it.label}</span>
                  {it.shortcut ? <kbd>{it.shortcut}</kbd> : null}
                </Menu.Item>
              ),
            )}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
export interface MenuButtonItem {
  label: string;
  description?: string;
  onClick: () => void;
}
/* pull-down menu button */
export function MenuButton({
  label,
  items,
  className = 'tb',
}: {
  label: ReactNode;
  items: MenuButtonItem[];
  className?: string;
}) {
  return (
    <Menu.Root>
      <Menu.Trigger className={className}>{label}</Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner className="cmenu-pos" side="bottom" align="start" sideOffset={4}>
          <Menu.Popup className="cmenu">
            {items.map(it => (
              <Menu.Item key={it.label} className="cm-item" onClick={it.onClick}>
                <span>{it.label}</span>
                {it.description ? <kbd>{it.description}</kbd> : null}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
/* wind direction dial: 0° = toward the camera (bottom), −90° = left, +90° = right, ±180° = away (top) */
export function Compass({
  value,
  onChange,
  size = 76,
}: {
  value: number;
  onChange: (deg: number) => void;
  size?: number;
}) {
  const ref = useRef<SVGSVGElement>(null),
    r = size / 2 - 8,
    a = (value * Math.PI) / 180;
  const fromEvent = (e: PointerEvent<SVGSVGElement>) => {
    const b = e.currentTarget.getBoundingClientRect(),
      dx = e.clientX - b.left - size / 2,
      dy = e.clientY - b.top - size / 2;
    let deg = (Math.atan2(dx, dy) * 180) / Math.PI;
    if (e.shiftKey) deg = Math.round(deg / 45) * 45;
    return Math.round(deg);
  };
  const c = size / 2;
  return (
    <svg
      ref={ref}
      className="compass"
      width={size}
      height={size}
      role="slider"
      aria-label="Wind direction"
      aria-valuemin={-180}
      aria-valuemax={180}
      aria-valuenow={value}
      tabIndex={0}
      onKeyDown={e => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          let d = value + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 15 : 1);
          if (d > 180) d -= 360;
          if (d < -180) d += 360;
          onChange(d);
        }
      }}
      onPointerDown={e => {
        e.currentTarget.setPointerCapture(e.pointerId);
        onChange(fromEvent(e));
      }}
      onPointerMove={e => {
        if (e.buttons & 1) onChange(fromEvent(e));
      }}
    >
      <circle cx={c} cy={c} r={r} className="ring" />
      {[0, 90, 180, 270].map(d => {
        const s = Math.sin((d * Math.PI) / 180),
          co = Math.cos((d * Math.PI) / 180);
        return (
          <line key={d} x1={c + s * (r - 4)} y1={c + co * (r - 4)} x2={c + s * r} y2={c + co * r} className="tick" />
        );
      })}
      <text x={c} y={size - 1} className="cl">
        cam
      </text>
      <text x={2} y={c + 3} className="cl">
        L
      </text>
      <text x={size - 7} y={c + 3} className="cl">
        R
      </text>
      <line
        x1={c - Math.sin(a) * (r - 10)}
        y1={c - Math.cos(a) * (r - 10)}
        x2={c + Math.sin(a) * (r - 6)}
        y2={c + Math.cos(a) * (r - 6)}
        className="arrow"
      />
      <circle cx={c + Math.sin(a) * (r - 6)} cy={c + Math.cos(a) * (r - 6)} r="3.5" className="head" />
    </svg>
  );
}
/** global shortcuts: `map` returns the action for a key press (or nothing); typing in fields is left alone */
export function useKeyboard(map: (e: KeyboardEvent) => (() => void) | null | undefined) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const el = e.target instanceof Element ? e.target : null,
        tag = el?.tagName,
        role = el?.getAttribute('role');
      if (
        (el instanceof HTMLInputElement && el.type !== 'range' && el.type !== 'checkbox') ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT'
      )
        return;
      if (role === 'slider' || role === 'option' || role === 'menuitem' || role === 'combobox') return;
      const f = map(e);
      if (f) {
        e.preventDefault();
        f();
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  });
}
