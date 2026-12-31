import { useState, type MouseEvent, type ReactNode } from 'react';
import { NumberField } from '@base-ui/react/number-field';
import { Checkbox } from '@base-ui/react/checkbox';
import { studio, useStudio, usePlay, playState, readoutTime, useProject } from '../../store.ts';
import { evalKeys } from '../../model/ease.ts';
import { paramSpec, sceneDefaults } from '../../model/project.ts';
import type { Span } from '../../model/arrange.ts';
import { hasOwn, isAnimated, isMotion } from '../../model/own-settings.ts';
import { scopeOf } from '../../model/param-path.ts';
import { BAR_END, BAR_START, tBar } from '../../model/song.ts';
import type {
  BoolSpec,
  ColorSpec,
  FigureSpec,
  Key,
  ParamSpec,
  ParamValue,
  Scene,
  SelectSpec,
} from '../../model/types.ts';
import { Check } from './icons.tsx';
import { useMedia } from '../../server/media.ts';
import { RAY_SCENE_DRAWN_PERSON } from '../../constants.ts';
import { useInspectedClip } from '../inspector/inspected-clip.ts';
import { formatValue } from '../timeline/labels.ts';
import type { ClientPoint } from '../timeline/layout.ts';
import { settingAt } from '../../store/setting-values.ts';
import { ContextMenu } from './context-menu.tsx';
import { KeyStrip } from './key-strip.tsx';
import { KeyDiamond, KeyframeNav } from './keyframe-nav.tsx';
import { numberFormat } from './number-format.ts';
import { Popup } from './popup.tsx';
import { rowMenu, showOwnSettings } from './row-menu.ts';
import { Slider } from './slider.tsx';

interface ParamRowProps {
  path: string;
  label?: string;
  span?: Span;
}

export function ParamRow(props: ParamRowProps) {
  const animated = useProject(p => isAnimated(p.anim, props.path));
  return animated ? <AnimatedRow {...props} /> : <StaticRow {...props} />;
}

function StaticRow(props: ParamRowProps) {
  const value = useStudio(s => s.valueAt(props.path, 0));
  return <RowBody {...props} value={value} keys={null} />;
}

function AnimatedRow(props: ParamRowProps) {
  const keys = useProject(p => p.anim[props.path]);
  const value = usePlay(play => evalKeys(keys, tBar(readoutTime(play))));
  return <RowBody {...props} value={value} keys={keys} />;
}

const DEFAULTS = new Map<string, Scene>();
function defaultFor(path: string, spec: ParamSpec, accent: string): ParamValue {
  if (path.includes('.') || path.includes(':')) return spec.def;
  let d = DEFAULTS.get(accent);
  if (!d) DEFAULTS.set(accent, (d = sceneDefaults(accent)));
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

type RowBodyProps = ParamRowProps & { value: ParamValue; keys: Key[] | null };

function RowBody({ path, label, span, value, keys }: RowBodyProps) {
  const spec = paramSpec(path);
  const { id: clipId } = useInspectedClip();
  const [menuAt, setMenuAt] = useState<ClientPoint | null>(null);
  const setParam = useStudio(s => s.setParam);
  const setFocus = useStudio(s => s.setFocusParam);
  const focus = useStudio(s => s.focusParam);
  const accent = useProject(p => p.meta.accent.hex);
  if (!spec) return null;
  const now = () => (keys ? readoutTime(playState()) : playState().t);
  const set = (v: ParamValue) => setParam(path, v, now());
  const animated = !!keys;
  const standard = defaultFor(path, spec, accent);
  const changed = !path.includes(':') && !animated && differs(value, standard, spec);
  const rowClass =
    'row' + (animated ? ' animated' : '') + (focus === path && animated ? ' focus' : '') + (changed ? ' changed' : '');
  const name = label || spec.label;
  const focusIfAnimated = () => {
    if (animated) setFocus(path);
  };
  const openMenu = (event: MouseEvent) => {
    if (!spec.anim) return;
    event.preventDefault();
    setMenuAt({ clientX: event.clientX, clientY: event.clientY });
  };
  const more = (
    <button className="row-more" title="More for this setting (or right-click it)" onClick={openMenu}>
      ⋯
    </button>
  );
  const row = (nav: ReactNode) =>
    spec.type === 'num' ? (
      <NumberField.Root
        className={rowClass}
        value={typeof value === 'number' ? value : spec.def}
        min={spec.min}
        max={spec.max}
        step={spec.step}
        largeStep={spec.step * 10}
        format={numberFormat(spec.step)}
        onContextMenu={openMenu}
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
          <span onDoubleClick={() => set(standard)} onClick={focusIfAnimated}>
            {name}
          </span>
          <ScrubCursor />
        </NumberField.ScrubArea>
        <div className="ctl">
          <Slider
            value={typeof value === 'number' ? value : spec.def}
            min={spec.min}
            max={spec.max}
            step={spec.step}
            onChange={set}
          />
          <NumberField.Group className="numgroup">
            <NumberField.Input className="num" />
          </NumberField.Group>
          <span className="unit">{spec.unit || ''}</span>
        </div>
        {nav}
      </NumberField.Root>
    ) : (
      <div className={rowClass} title={(spec.help ? spec.help + '\n' : '') + 'Double-click the name to reset'}>
        <div className="lab static" onClick={focusIfAnimated} onDoubleClick={() => set(standard)}>
          {name}
        </div>
        <div className="ctl">
          <ValueControl spec={spec} value={value} onChange={set} />
        </div>
        {nav}
      </div>
    );
  return (
    <>
      {row(<RowNav path={path} keys={keys} spec={spec} now={now} more={more} />)}
      {keys && (
        <div className="keyline">
          <span className={'keyline-name' + (span && scopeOf(path).kind === 'project' ? ' for-project' : '')}>
            {span && scopeOf(path).kind === 'project' ? 'Whole project' : countOf(keys)}
          </span>
          <KeyStrip path={path} keys={keys} span={span ?? { start: BAR_START, end: BAR_END }} />
          {more}
        </div>
      )}
      <ScopeFoot path={path} seenOn={span ? 'item' : 'project'} />
      {menuAt && (
        <ContextMenu
          x={menuAt.clientX}
          y={menuAt.clientY}
          items={rowMenu({ path, clipId, span, standard })}
          onClose={() => setMenuAt(null)}
        />
      )}
    </>
  );
}

const countOf = ({ length }: readonly Key[]) => `${length} keyframe${length === 1 ? '' : 's'}`;

interface RowNavProps {
  path: string;
  keys: Key[] | null;
  spec: ParamSpec;
  now: () => number;
  more: ReactNode;
}

function RowNav({ path, keys, spec, now, more }: RowNavProps) {
  if (!spec.anim) return <span />;
  if (keys) return <KeyframeNav path={path} keys={keys} now={now} />;
  return (
    <div className="kfnav">
      <KeyDiamond path={path} state="none" now={now} />
      {more}
    </div>
  );
}

function ScopeFoot({ path, seenOn }: { path: string; seenOn: 'item' | 'project' }) {
  const clip = useInspectedClip();
  const scope = scopeOf(path);
  const clipHasOwn = useProject(p => hasOwn(p.anim, clip, scope.key));
  if (scope.kind === 'clip' && !isMotion(scope.key)) return <FollowFoot path={path} settingKey={scope.key} />;
  if (scope.kind !== 'project' || seenOn === 'item' || !clipHasOwn) return null;
  return (
    <p className="scope-foot for-clip">
      This clip has its own value
      <button onClick={showOwnSettings}>Open it</button>
    </p>
  );
}

function FollowFoot({ path, settingKey }: { path: string; settingKey: string }) {
  const project = useProject(p => p);
  const inProject = usePlay(play =>
    formatValue(Number(settingAt(project, settingKey, tBar(readoutTime(play)))), paramSpec(path)),
  );
  return (
    <p className="scope-foot for-project">
      Whole project: {inProject}
      <button onClick={() => studio().followProject(path)}>Follow it</button>
    </p>
  );
}

function FigurePicker({ value, onChange }: { value: string; onChange: (person: string) => void }) {
  const figures = useMedia().filter(({ figure }) => figure);
  const options = {
    [RAY_SCENE_DRAWN_PERSON]: 'Drawn figure',
    ...Object.fromEntries(figures.map(({ id, label }) => [id, label])),
  };
  return <Popup value={value} options={options} onChange={onChange} />;
}

function ValueControl({
  spec,
  value,
  onChange,
}: {
  spec: SelectSpec | ColorSpec | BoolSpec | FigureSpec;
  value: ParamValue;
  onChange: (v: ParamValue) => void;
}) {
  if (spec.type === 'select') return <Popup value={String(value)} options={spec.options} onChange={onChange} />;
  if (spec.type === 'figure') return <FigurePicker value={String(value)} onChange={onChange} />;
  if (spec.type === 'color')
    return (
      <>
        <input type="color" className="well" value={String(value)} onChange={e => onChange(e.target.value)} />
        <span className="hex">{String(value)}</span>
      </>
    );
  return (
    <Checkbox.Root className="bcheck" checked={!!value} onCheckedChange={checked => onChange(checked)}>
      <Checkbox.Indicator className="bcheck-ind">
        <Check />
      </Checkbox.Indicator>
    </Checkbox.Root>
  );
}
