import { useState, type ReactNode } from 'react';
import { useStudio, useProject } from '../../store.ts';
import { Section } from '../controls/section.tsx';
import { ParamRow } from '../controls/param-row.tsx';
import { MenuButton } from '../controls/menu-button.tsx';
import { EMITTER_GROUPS } from '../../model/emitter-params.ts';
import { EMITTER_PRESET_LABELS, type EmitterPreset } from '../../model/emitter-presets.ts';
import { isOnPicture } from '../../model/compile-emitters.ts';
import { paramSpec } from '../../model/project.ts';
import { BAR_END } from '../../model/song.ts';
import type { Emitter } from '../../model/types.ts';
import { NumRow } from './num-row.tsx';
import { Activity, EmitterColorStops, EmitterCurve, EmitterPicture, RateFollow } from './emitter-extras.tsx';
import { curveShapeName } from './life-curves.tsx';
import { SettingSearch, matches } from './param-groups.tsx';

const isShape = (e: Emitter) => ['box', 'sphere', 'disc'].includes(e.type);
const usesStops = (e: Emitter) => ['gradient', 'random', 'layerRamp', 'layerRandom'].includes(e.colorMode);
const follows = (e: Emitter) => e.rateSource !== 'manual';
const isBurst = (e: Emitter) => e.mode === 'explode';
const hasChildren = (e: Emitter) => e.childMode !== 'none';
const hidesUnless = (keys: readonly string[], isNeeded: (e: Emitter) => boolean) => ({ keys, isNeeded });
const CONDITIONAL_ROWS = [
  hidesUnless(['rate', 'prewarm', 'beatPulse'], e => !isBurst(e)),
  hidesUnless(['beatEvery'], e => !isBurst(e) && e.beatPulse > 0),
  hidesUnless(['burst', 'burstEvery'], isBurst),
  hidesUnless(['burstAt'], e => isBurst(e) && !follows(e)),
  hidesUnless(['rateStartMph'], follows),
  hidesUnless(['rateRest', 'rateFullMph'], e => follows(e) && !isBurst(e)),
  hidesUnless(['part'], isOnPicture),
  hidesUnless(['sizeX', 'sizeY', 'sizeZ', 'hollow'], isShape),
  hidesUnless(['dirX', 'dirY'], e => e.dir === 'directional'),
  hidesUnless(['spread'], e => e.dir !== 'uniform'),
  hidesUnless(['tumble'], e => ['star', 'cloud', 'shard'].includes(e.look)),
  hidesUnless(['color'], e => e.colorMode === 'single'),
  hidesUnless(['floorY'], e => e.floor !== 'none'),
  hidesUnless(['bounce'], e => e.floor === 'bounce'),
  hidesUnless(['taper'], e => e.trail > 0),
  hidesUnless(['strandWidth', 'stray'], e => e.strands > 0),
  hidesUnless(['tiltVar'], e => e.strands > 0 && e.type === 'disc'),
  hidesUnless(['childCount', 'childLife', 'childSpeed', 'childInherit', 'childSize', 'childColor'], hasChildren),
];
const isHidden = (e: Emitter, key: string) =>
  CONDITIONAL_ROWS.some(({ keys, isNeeded }) => keys.includes(key) && !isNeeded(e));
type SelectKey = 'type' | 'rateSource' | 'dir' | 'colorMode' | 'look' | 'floor' | 'childMode';
const optionLabel = (e: Emitter, key: SelectKey) => {
  const spec = paramSpec(`em:x.${key}`);
  const chosen = e[key];
  return spec?.type === 'select' ? (spec.options[chosen] ?? chosen) : chosen;
};
const n2 = (v: number) => (Math.round(v * 100) / 100).toString();
interface GroupUi {
  summary?: (e: Emitter) => string;
  extra?: (e: Emitter) => ReactNode;
}
const rateSummary = (e: Emitter) => {
  if (follows(e)) return `${optionLabel(e, 'rateSource')} · ${e.rateStartMph}–${e.rateFullMph} mph`;
  return !isBurst(e) && e.beatPulse > 0 ? 'pulses on the beat' : 'manual';
};
const GROUP_UI: Record<string, GroupUi> = {
  Emission: {
    summary: e => optionLabel(e, 'type'),
    extra: e => (e.type === 'picture' ? <EmitterPicture e={e} /> : null),
  },
  'Position & shape': {
    summary: e => (isOnPicture(e) ? 'moves with the picture' : `${n2(e.posX)}, ${n2(e.posY)}, ${n2(e.posZ)}`),
  },
  'Rate source': {
    summary: rateSummary,
    extra: e => (follows(e) ? <RateFollow e={e} /> : null),
  },
  'Direction & speed': { summary: e => `${optionLabel(e, 'dir')} · ${n2(e.vel)} u/s` },
  Particle: { summary: e => `${optionLabel(e, 'look')} · ${n2(e.life)} s · size ${n2(e.psize)}` },
  'Size over life': {
    summary: e => curveShapeName(e.sizeCurve),
    extra: e => <EmitterCurve e={e} field="sizeCurve" axis="Size" />,
  },
  'Opacity over life': {
    summary: e => curveShapeName(e.opacityCurve),
    extra: e => <EmitterCurve e={e} field="opacityCurve" axis="Opacity" />,
  },
  'Colour over life': {
    summary: e =>
      usesStops(e) ? `${optionLabel(e, 'colorMode')} · ${e.colorStops.length} colours` : optionLabel(e, 'colorMode'),
    extra: e => (usesStops(e) ? <EmitterColorStops e={e} field="colorStops" /> : null),
  },
  Physics: {
    summary: e =>
      e.floor === 'none'
        ? `gravity ${n2(e.gravity)} · turbulence ${n2(e.turb)}`
        : `gravity ${n2(e.gravity)} · floor: ${optionLabel(e, 'floor').toLowerCase()}`,
  },
  'Force field': { summary: e => `pull ${n2(e.pull)} · vortex ${n2(e.spin)}` },
  Strands: { summary: e => (e.strands > 0 ? `${e.strands}` : 'none') },
  Trail: { summary: e => (e.trail > 0 ? `${n2(e.trail)} s` : 'none') },
  'Particles from particles': {
    summary: e => optionLabel(e, 'childMode'),
    extra: e => (hasChildren(e) && e.childColor === 'own' ? <EmitterColorStops e={e} field="childStops" /> : null),
  },
};

export function EmitterPanel({ id }: { id: string }) {
  const emitter = useProject(p => p.emitters.find(x => x.id === id));
  const setEmitter = useStudio(s => s.setEmitter);
  const deleteEmitter = useStudio(s => s.deleteEmitter);
  const restyleEmitter = useStudio(s => s.restyleEmitter);
  const duplicateEmitter = useStudio(s => s.duplicateEmitter);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string | null>(EMITTER_GROUPS[0]?.title ?? null);
  const [all, setAll] = useState(false);
  const q = query.trim().toLowerCase();
  if (!emitter) return <div className="empty">Select an emitter in the timeline, or add one from the Library.</div>;
  const { start, end } = emitter;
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
              onClick: () => restyleEmitter(id, preset),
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
                  span={emitter}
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
