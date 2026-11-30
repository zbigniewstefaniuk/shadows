/* Selection tab for an emitter: name, on/off, what it is doing over its range, timing, and its parameter groups.
   Groups that don't matter for this emitter start collapsed and show a one-line summary instead. */
import { useState, type ReactNode } from 'react';
import { useStudio, useProject } from '../../store.ts';
import { Section } from '../controls/Section.tsx';
import { ParamRow } from '../controls/ParamRow.tsx';
import { MenuButton } from '../controls/MenuButton.tsx';
import {
  EMITTER_GROUPS,
  EMITTER_PRESETS,
  EMITTER_PRESET_LABELS,
  paramSpec,
  type EmitterPreset,
} from '../../model/project.ts';
import { BAR_END } from '../../model/song.ts';
import type { Emitter, SelectSpec } from '../../model/types.ts';
import { NumRow } from './NumRow.tsx';
import { Activity, ColorRamp, SizeRamp, SpeedTrigger } from './EmitterExtras.tsx';
import { SettingSearch, matches } from './ParamGroups.tsx';

const RAMP_COLOUR = ['colStops', 'color2', 'colEase'],
  SIZE_RAMP = ['sizeA', 'sizeM', 'sizeB', 'sizeMid', 'sizeEase'];
const isShape = (e: Emitter) => ['box', 'sphere', 'disc'].includes(e.type),
  isLayer = (e: Emitter) => e.type === 'layer' || e.type === 'logo';
/** params that don't apply to this emitter's mode, shape, direction, trigger or ramps */
const isHidden = (e: Emitter, key: string) => {
  const ramped = e.colorMode === 'gradient' || e.colorMode === 'layerRamp';
  return (
    (e.mode === 'explode' && key === 'rate') ||
    (e.mode !== 'explode' && (key === 'burst' || key === 'burstAt')) ||
    (e.trigger === 'speed' && key === 'burstAt') ||
    (e.trigger !== 'speed' && (key === 'trigMph' || key === 'trigRamp')) ||
    (!isShape(e) && (key === 'sizeX' || key === 'sizeY' || key === 'sizeZ')) ||
    (e.dir !== 'directional' && (key === 'dirX' || key === 'dirY')) ||
    (e.sizeLife !== 'ramp' && SIZE_RAMP.includes(key)) ||
    (!ramped && RAMP_COLOUR.includes(key)) ||
    ((e.colorMode === 'layer' || e.colorMode === 'layerRamp') && key === 'color') ||
    ((!ramped || e.colStops !== '3') && (key === 'color3' || key === 'colMid'))
  );
};
/** the label a select param shows for its current value */
const optionLabel = (e: Emitter, key: keyof Emitter) => {
  const spec = paramSpec(`em:x.${key}`) as SelectSpec | undefined;
  return spec?.options[String(e[key])] ?? String(e[key]);
};
const n2 = (v: number) => (Math.round(v * 100) / 100).toString();
interface GroupUi {
  /** one-line summary in the header (shown while collapsed, too) */
  summary?: (e: Emitter) => string;
  /** live readouts and quick picks under the rows */
  extra?: (e: Emitter) => ReactNode;
}
const GROUP_UI: Record<string, GroupUi> = {
  Emission: { summary: e => optionLabel(e, 'type') },
  'Position & shape': {
    summary: e => (isLayer(e) ? 'moves with the layer' : `${n2(e.posX)}, ${n2(e.posY)}, ${n2(e.posZ)}`),
  },
  'Direction & speed': { summary: e => `${optionLabel(e, 'dir')} · ${n2(e.vel)} u/s` },
  'Speed trigger': {
    summary: e => (e.trigger === 'speed' ? `above ${e.trigMph} mph` : 'always on'),
    extra: e => <SpeedTrigger e={e} />,
  },
  Particle: { summary: e => `${n2(e.life)} s · size ${n2(e.psize)}` },
  'Size over life': {
    summary: e => optionLabel(e, 'sizeLife'),
    extra: e => <SizeRamp e={e} />,
  },
  'Colour over life': {
    summary: e => optionLabel(e, 'colorMode'),
    extra: e => (e.colorMode === 'single' || e.colorMode === 'layer' ? null : <ColorRamp e={e} />),
  },
  Physics: { summary: e => `gravity ${n2(e.gravity)} · turbulence ${n2(e.turb)}` },
};
/** what "Restyle as…" keeps: the emitter's identity, timing and placement */
const KEEP: (keyof Emitter)[] = ['id', 'name', 'enabled', 'start', 'end', 'burstAt', 'posX', 'posY', 'posZ'];

export function EmitterPanel({ id }: { id: string }) {
  const emitter = useProject(p => p.emitters.find(x => x.id === id)),
    variant = useProject(p => p.variant),
    setEmitter = useStudio(s => s.setEmitter),
    deleteEmitter = useStudio(s => s.deleteEmitter),
    duplicateEmitter = useStudio(s => s.duplicateEmitter);
  /* one group open at a time (Emission first); a search opens every group with a match */
  const [query, setQuery] = useState(''),
    [open, setOpen] = useState<string | null>(EMITTER_GROUPS[0]?.[0] ?? null),
    [all, setAll] = useState(false);
  const q = query.trim().toLowerCase();
  if (!emitter) return <div className="empty">Select an emitter in the timeline, or add one from the Library.</div>;
  const { start, end } = emitter;
  const restyle = (preset: EmitterPreset) => {
    const look: Partial<Emitter> = { ...EMITTER_PRESETS[preset](variant) };
    for (const k of KEEP) delete look[k];
    setEmitter(id, look);
  };
  return (
    <>
      <div className="phead" style={{ position: 'static' }}>
        <input
          className="num"
          style={{ width: 'auto', flex: 1, textAlign: 'left', fontFamily: 'var(--font)' }}
          value={emitter.name}
          onChange={ev => setEmitter(id, { name: ev.target.value }, 'name' + id)}
        />
        <label style={{ display: 'flex', gap: 6, alignItems: 'center', color: 'var(--t2)' }}>
          <input
            type="checkbox"
            className="check"
            checked={emitter.enabled !== false}
            onChange={ev => setEmitter(id, { enabled: ev.target.checked })}
          />
          On
        </label>
      </div>
      <Activity e={emitter} />
      <Section title="Timing">
        <NumRow
          label="Starts at bar"
          unit="bar"
          value={start + 1}
          min={0}
          max={BAR_END + 1}
          step={0.25}
          onChange={v => setEmitter(id, { start: Math.min(v - 1, end - 0.25) }, 'st' + id)}
        />
        <NumRow
          label="Ends at bar"
          unit="bar"
          value={end + 1}
          min={0}
          max={BAR_END + 1}
          step={0.25}
          onChange={v => setEmitter(id, { end: Math.max(v - 1, start + 0.25) }, 'en' + id)}
        />
        <div className="btnrow">
          <MenuButton
            className="pill"
            label="Restyle as…"
            items={(Object.entries(EMITTER_PRESET_LABELS) as [EmitterPreset, string][]).map(([preset, label]) => ({
              label,
              description: 'keeps timing & position',
              onClick: () => restyle(preset),
            }))}
          />
          <button className="pill" onClick={() => duplicateEmitter(id)}>
            Duplicate
          </button>
          <button className="pill danger" onClick={() => deleteEmitter(id)}>
            Delete
          </button>
        </div>
      </Section>
      <SettingSearch query={query} setQuery={setQuery} all={all} setAll={setAll} />
      {EMITTER_GROUPS.map(([title, params]) => {
        const ui = GROUP_UI[title],
          rows = params.filter(p => !isHidden(emitter, p.key) && matches(q, title, p));
        if (q && !rows.length) return null;
        return (
          <Section
            key={title + id}
            title={title}
            open={!!q || all || open === title}
            onOpenChange={o => {
              if (q) return;
              if (all) setAll(false);
              setOpen(o ? title : null);
            }}
            right={ui?.summary ? <span className="sh-sum">{ui.summary(emitter)}</span> : null}
          >
            {rows.map(p =>
              p.key === 'burstAt' ? (
                <NumRow
                  key="b"
                  label="Burst at bar"
                  unit="bar"
                  value={emitter.burstAt + 1}
                  min={0}
                  max={BAR_END + 1}
                  step={0.25}
                  onChange={v =>
                    setEmitter(
                      id,
                      { burstAt: v - 1, start: Math.min(start, v - 1.25), end: Math.max(end, v - 1 + 1) },
                      'ba' + id,
                    )
                  }
                />
              ) : (
                <ParamRow key={p.key} path={`em:${id}.${p.key}`} />
              ),
            )}
            {!q && ui?.extra?.(emitter)}
          </Section>
        );
      })}
    </>
  );
}
