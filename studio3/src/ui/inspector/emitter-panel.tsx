import { useState, type ReactNode } from 'react';
import { useStudio, useProject } from '../../store.ts';
import { Section } from '../controls/section.tsx';
import { ParamRow } from '../controls/param-row.tsx';
import { MenuButton } from '../controls/menu-button.tsx';
import {
  EMITTER_GROUPS,
  EMITTER_PRESETS,
  EMITTER_PRESET_LABELS,
  paramSpec,
  type EmitterPreset,
} from '../../model/project.ts';
import { BAR_END } from '../../model/song.ts';
import type { Emitter } from '../../model/types.ts';
import { NumRow } from './num-row.tsx';
import { Activity, EmitterColorStops, EmitterSizeCurve, RateFollow } from './emitter-extras.tsx';
import { curveShapeName } from './life-curves.tsx';
import { SettingSearch, matches } from './param-groups.tsx';

const isShape = (e: Emitter) => ['box', 'sphere', 'disc'].includes(e.type);
const isLayer = (e: Emitter) => e.type === 'layer' || e.type === 'logo';
const usesStops = (e: Emitter) => e.colorMode === 'gradient' || e.colorMode === 'layerRamp';
const follows = (e: Emitter) => e.rateSource !== 'manual';
const isHidden = (e: Emitter, key: string) =>
  (e.mode === 'explode' && key === 'rate') ||
  (e.mode !== 'explode' && (key === 'burst' || key === 'burstAt')) ||
  (follows(e) && key === 'burstAt') ||
  (!follows(e) && (key === 'rateStartMph' || key === 'rateFullMph')) ||
  (!isShape(e) && (key === 'sizeX' || key === 'sizeY' || key === 'sizeZ')) ||
  (e.dir !== 'directional' && (key === 'dirX' || key === 'dirY')) ||
  (e.colorMode !== 'single' && key === 'color');
const optionLabel = (e: Emitter, key: 'type' | 'rateSource' | 'dir' | 'colorMode') => {
  const spec = paramSpec(`em:x.${key}`);
  const chosen = e[key];
  return spec?.type === 'select' ? (spec.options[chosen] ?? chosen) : chosen;
};
const n2 = (v: number) => (Math.round(v * 100) / 100).toString();
interface GroupUi {
  summary?: (e: Emitter) => string;
  extra?: (e: Emitter) => ReactNode;
}
const GROUP_UI: Record<string, GroupUi> = {
  Emission: { summary: e => optionLabel(e, 'type') },
  'Position & shape': {
    summary: e => (isLayer(e) ? 'moves with the layer' : `${n2(e.posX)}, ${n2(e.posY)}, ${n2(e.posZ)}`),
  },
  'Rate source': {
    summary: e => (follows(e) ? `${optionLabel(e, 'rateSource')} · ${e.rateStartMph}–${e.rateFullMph} mph` : 'manual'),
    extra: e => (follows(e) ? <RateFollow e={e} /> : null),
  },
  'Direction & speed': { summary: e => `${optionLabel(e, 'dir')} · ${n2(e.vel)} u/s` },
  Particle: { summary: e => `${n2(e.life)} s · size ${n2(e.psize)}` },
  'Size over life': {
    summary: e => curveShapeName(e.sizeCurve),
    extra: e => <EmitterSizeCurve e={e} />,
  },
  'Colour over life': {
    summary: e =>
      usesStops(e) ? `${optionLabel(e, 'colorMode')} · ${e.colorStops.length} colours` : optionLabel(e, 'colorMode'),
    extra: e => (usesStops(e) ? <EmitterColorStops e={e} /> : null),
  },
  Physics: { summary: e => `gravity ${n2(e.gravity)} · turbulence ${n2(e.turb)}` },
};
const KEEP: (keyof Emitter)[] = ['id', 'name', 'enabled', 'start', 'end', 'burstAt', 'posX', 'posY', 'posZ'];

export function EmitterPanel({ id }: { id: string }) {
  const emitter = useProject(p => p.emitters.find(x => x.id === id));
  const accent = useProject(p => p.meta.accent.hex);
  const setEmitter = useStudio(s => s.setEmitter);
  const deleteEmitter = useStudio(s => s.deleteEmitter);
  const duplicateEmitter = useStudio(s => s.duplicateEmitter);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string | null>(EMITTER_GROUPS[0]?.title ?? null);
  const [all, setAll] = useState(false);
  const q = query.trim().toLowerCase();
  if (!emitter) return <div className="empty">Select an emitter in the timeline, or add one from the Library.</div>;
  const { start, end } = emitter;
  const restyle = (preset: EmitterPreset) => {
    const look: Partial<Emitter> = { ...EMITTER_PRESETS[preset](accent) };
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
            checked={emitter.enabled}
            onChange={ev => setEmitter(id, { enabled: ev.target.checked })}
          />
          On
        </label>
      </div>
      <Activity e={emitter} />
      <Section title="Timing" remember="emitter-timing">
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
      {EMITTER_GROUPS.map(({ title, params }) => {
        const ui = GROUP_UI[title];
        const rows = params.filter(p => !isHidden(emitter, p.key) && matches(q, title, p));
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
                <ParamRow
                  key={p.key}
                  path={`em:${id}.${p.key}`}
                  label={p.key === 'rate' && follows(emitter) ? 'Particles / s at full speed' : undefined}
                />
              ),
            )}
            {!q && ui?.extra?.(emitter)}
          </Section>
        );
      })}
    </>
  );
}
