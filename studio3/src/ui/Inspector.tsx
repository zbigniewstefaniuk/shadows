import React from 'react';
import { useStudio, usePlay, useProject, findKey, type MotionPreset } from '../store.ts';
import { Section, Segmented, ParamRow, Popup, NumField, Slider, Compass } from './controls.tsx';
import {
  ELEMENTS,
  TRANS,
  CAMP,
  LOOKS,
  MOTION_PARAMS,
  SCENE_GROUPS,
  LOOK_GROUPS,
  EMITTER_GROUPS,
  paramSpec,
} from '../model/project.ts';
import { EASES, type EasePreset } from '../model/ease.ts';
import { fmtBar, barT, tBar, BEAT, BAR_END, fmt, clamp } from '../model/song.ts';
import { RT, setPlaying, seek } from '../runtime.ts';
import { tearShare } from '../model/derive.ts';
import type { Clip, Interp } from '../model/types.ts';

export default function Inspector() {
  const tab = useStudio(s => s.view.inspector),
    setView = useStudio(s => s.setView),
    sel = useStudio(s => s.selection);
  const selLabel = sel.kind === 'emitter' ? 'Emitter' : sel.kind === 'key' ? 'Keyframe' : 'Clip';
  return (
    <div className="inspector">
      <div className="phead">
        <Segmented
          value={tab}
          options={{ selection: selLabel, physics: 'Physics', look: 'Look' }}
          onChange={v => setView({ inspector: v })}
        />
      </div>
      {tab === 'selection' &&
        (sel.kind === 'emitter' ? (
          <EmitterPanel id={sel.id} />
        ) : sel.kind === 'key' ? (
          <KeyPanel ids={sel.ids} />
        ) : (
          <ClipPanel />
        ))}
      {tab === 'physics' && (
        <>
          <TearMeter />
          {SCENE_GROUPS.map(([title, params]) => (
            <Section key={title} title={title}>
              {params.map(p => (p.key === 'windDir' ? <WindDirRow key="wd" /> : <ParamRow key={p.key} path={p.key} />))}
            </Section>
          ))}
        </>
      )}
      {tab === 'look' &&
        LOOK_GROUPS.map(([title, params]) => (
          <Section key={title} title={title}>
            {params.map(p => (
              <ParamRow key={p.key} path={p.key} />
            ))}
          </Section>
        ))}
    </div>
  );
}
/* live readout at the playhead: how fast the air moves over the image and how much of it is tearing off */
function TearMeter() {
  const t = usePlay(s => Math.round(s.t * 10) / 10),
    grip = useStudio(s => Number(s.valueAt('grip', t))),
    gripVar = useProject(p => p.scene.gripVar),
    wind = useStudio(s => Number(s.valueAt('wind', t)));
  const speed = RT.C ? RT.C.speedAt(t) : 0,
    share = tearShare(speed, grip, gripVar),
    lo = grip * (1 - gripVar / 100),
    hi = grip * (1 + gripVar / 100);
  return (
    <div className="tearmeter">
      <div className="tm-head">
        <span>At the playhead</span>
        <b className={share > 0 ? 'hot' : ''}>
          {share > 0 ? `${Math.round(share * 100)}% tearing off` : 'all particles holding'}
        </b>
      </div>
      <div
        className="tm-bar"
        title={`Grips are spread from ${Math.round(lo)} to ${Math.round(hi)} mph (fall-off ± variance)`}
      >
        <div
          className="tm-grip"
          style={{ left: `${clamp(lo / 150, 0, 1) * 100}%`, width: `${clamp((hi - lo) / 150, 0, 1) * 100}%` }}
        />
        <div className="tm-speed" style={{ left: `${clamp(speed / 150, 0, 1) * 100}%` }} />
      </div>
      <div className="tm-legend">
        <span>air {Math.round(speed)} mph</span>
        <span>wind {Math.round(wind)}</span>
        <span>
          grips {Math.round(lo)}–{Math.round(hi)}
        </span>
      </div>
    </div>
  );
}
function WindDirRow() {
  const v = useProject(p => p.scene.windDir),
    mode = useProject(p => p.scene.windMode),
    setParam = useStudio(s => s.setParam);
  const name =
    mode === 'vortex'
      ? 'vortex (direction unused)'
      : v === 0
        ? 'toward camera'
        : Math.abs(v) === 180
          ? 'away from camera'
          : v < 0
            ? `${-v}° left`
            : `${v}° right`;
  return (
    <div className="row" title="Drag the dial; hold Shift to snap to 45°">
      <div className="lab static">Direction</div>
      <div className="ctl">
        <Compass value={v} onChange={d => setParam('windDir', d, 0, 'winddir')} />
        <div style={{ display: 'grid', gap: 4 }}>
          <NumField value={v} step={1} min={-180} max={180} onChange={d => setParam('windDir', d, 0)} />
          <span className="unit" style={{ width: 'auto' }}>
            {name}
          </span>
        </div>
      </div>
      <span />
    </div>
  );
}
const clipIdAt = (clips: Clip[], t: number) => {
  const b = tBar(t);
  return (clips.find(x => b < x.end) || clips[clips.length - 1]).id;
};
/* the selected clip, or the one under the playhead — re-renders only when that clip changes, not on every tick */
function useCurrentClip() {
  const sel = useStudio(s => s.selection),
    clips = useProject(p => p.clips),
    underPlayhead = usePlay(s => clipIdAt(clips, s.t));
  const id = sel.kind === 'clip' && sel.id && clips.some(x => x.id === sel.id) ? sel.id : underPlayhead;
  return clips.find(x => x.id === id) || clips[0];
}
function ClipPanel() {
  const c = useCurrentClip(),
    media = useStudio(s => s.media),
    setClip = useStudio(s => s.setClip),
    setTransKind = useStudio(s => s.setTransKind),
    preset = useStudio(s => s.applyMotionPreset);
  const del = useStudio(s => s.deleteClip),
    sceneDebris = useProject(p => p.scene.debris);
  if (!c) return <div className="empty">No clip.</div>;
  const photos = Object.fromEntries(media.filter(m => m.type === 'photo').map(m => [m.id, `${m.id} · ${m.label}`])),
    videos = Object.fromEntries(media.filter(m => m.type === 'video').map(m => [m.id, `${m.id} · ${m.label}`]));
  const len = c.end - c.start;
  return (
    <>
      <Section
        title="Clip"
        right={
          <span style={{ color: 'var(--t3)', fontWeight: 400 }}>
            {fmtBar(c.start)} → {fmtBar(c.end)} · {len.toFixed(2)} bars
          </span>
        }
      >
        <div className="row">
          <div className="lab static">On screen</div>
          <div className="ctl">
            <Popup
              value={c.subject}
              groups={[
                ['Particles', ELEMENTS],
                ['Photos', photos],
                ['Videos', videos],
              ]}
              onChange={v => setClip(c.id, { subject: v })}
            />
          </div>
          <span />
        </div>
        <div className="row">
          <div className="lab static">Camera</div>
          <div className="ctl">
            <Popup value={c.camera} options={CAMP} onChange={v => setClip(c.id, { camera: v })} />
          </div>
          <span />
        </div>
        <div className="row">
          <div className="lab static">Look</div>
          <div className="ctl">
            <Popup value={c.look} options={LOOKS} onChange={v => setClip(c.id, { look: v })} />
          </div>
          <span />
        </div>
        <div className="btnrow">
          <button
            className="pill"
            onClick={() => {
              setPlaying(false);
              seek(barT(Math.max(c.start, -0.2)) + 0.01);
            }}
          >
            Go to start
          </button>
          <button className="pill danger" onClick={() => del(c.id)}>
            Delete clip
          </button>
        </div>
      </Section>
      <Section title="Transition in">
        <div className="row">
          <div className="lab static">Type</div>
          <div className="ctl">
            <Popup value={c.trans.kind} options={TRANS} onChange={v => setTransKind(c.id, v)} />
          </div>
          <span />
        </div>
        <NumRow
          label="Length"
          unit="beats"
          value={c.trans.beats}
          min={0.25}
          max={32}
          step={0.25}
          onChange={v => setClip(c.id, { trans: { beats: v } }, 'tl' + c.id)}
        />
        <NumRow
          label="Lead-in"
          unit="beats"
          value={c.trans.lead}
          min={0}
          max={8}
          step={0.25}
          onChange={v => setClip(c.id, { trans: { lead: v } }, 'tlead' + c.id)}
          help="Anticipation before the cut (the supernova implodes before the downbeat)."
        />
        <NumRow
          label="Debris"
          unit="%"
          value={c.trans.debris ?? sceneDebris}
          min={0}
          max={100}
          step={1}
          onChange={v => setClip(c.id, { trans: { debris: v } }, 'tdeb' + c.id)}
          help="Share of particles that fly; the rest morph quietly. Default comes from Physics."
        />
        <p className="help">
          The transition starts {c.trans.lead} beats before the cut and lasts {c.trans.beats} beats (
          {(c.trans.beats * BEAT).toFixed(2)} s).
        </p>
      </Section>
      <Section title="Motion (keyframes)">
        <p className="help">
          Moving the image is what makes particles fall off: spin it and the outer parts tear away and fly in the
          direction they were moving.
        </p>
        <div className="btnrow">
          {(
            [
              ['spin-left', 'Spin left'],
              ['spin-right', 'Spin right'],
              ['whip', 'Whip'],
              ['swing', 'Swing'],
              ['tilt', 'Tilt'],
              ['push', 'Push'],
              ['reset', 'Clear'],
            ] satisfies [MotionPreset, string][]
          ).map(([k, l]) => (
            <button key={k} className="pill" onClick={() => preset(c.id, k)}>
              {l}
            </button>
          ))}
        </div>
        {MOTION_PARAMS.map(p => (
          <ParamRow key={p.key} path={p.key} />
        ))}
      </Section>
    </>
  );
}
interface NumRowProps {
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  help?: string;
}
function NumRow({ label, unit, value, min, max, step, onChange, help }: NumRowProps) {
  return (
    <div className="row" title={help || ''}>
      <div className="lab static">{label}</div>
      <div className="ctl">
        <Slider value={value} min={min} max={max} step={step} onChange={onChange} />
        <NumField value={value} step={step} min={min} max={max} onChange={onChange} />
        <span className="unit">{unit}</span>
      </div>
      <span />
    </div>
  );
}
function EmitterPanel({ id }: { id: string }) {
  const e = useProject(p => p.emitters.find(x => x.id === id)),
    setEm = useStudio(s => s.setEmitter),
    del = useStudio(s => s.deleteEmitter),
    dup = useStudio(s => s.duplicateEmitter);
  if (!e) return <div className="empty">Select an emitter in the timeline, or add one from the Library.</div>;
  const hide = (k: string) =>
    (e.mode === 'explode' && k === 'rate') ||
    (e.mode !== 'explode' && (k === 'burst' || k === 'burstAt')) ||
    (!['box', 'sphere', 'disc'].includes(e.type) && k.startsWith('size') && k.length === 5) ||
    (e.dir !== 'directional' && (k === 'dirX' || k === 'dirY'));
  return (
    <>
      <div className="phead" style={{ position: 'static' }}>
        <input
          className="num"
          style={{ width: 'auto', flex: 1, textAlign: 'left', fontFamily: 'var(--font)' }}
          value={e.name}
          onChange={ev => setEm(id, { name: ev.target.value }, 'name' + id)}
        />
        <label style={{ display: 'flex', gap: 6, alignItems: 'center', color: 'var(--t2)' }}>
          <input
            type="checkbox"
            className="check"
            checked={e.enabled !== false}
            onChange={ev => setEm(id, { enabled: ev.target.checked })}
          />
          On
        </label>
      </div>
      <Section title="Timing">
        <NumRow
          label="Starts at bar"
          unit="bar"
          value={e.start + 1}
          min={0}
          max={BAR_END + 1}
          step={0.25}
          onChange={v => setEm(id, { start: Math.min(v - 1, e.end - 0.25) }, 'st' + id)}
        />
        <NumRow
          label="Ends at bar"
          unit="bar"
          value={e.end + 1}
          min={0}
          max={BAR_END + 1}
          step={0.25}
          onChange={v => setEm(id, { end: Math.max(v - 1, e.start + 0.25) }, 'en' + id)}
        />
        <div className="btnrow">
          <button className="pill" onClick={() => dup(id)}>
            Duplicate
          </button>
          <button className="pill danger" onClick={() => del(id)}>
            Delete emitter
          </button>
        </div>
      </Section>
      {EMITTER_GROUPS.map(([title, params]) => (
        <Section key={title} title={title}>
          {params
            .filter(p => !hide(p.key))
            .map(p =>
              p.key === 'burstAt' ? (
                <NumRow
                  key="b"
                  label="Burst at bar"
                  unit="bar"
                  value={e.burstAt + 1}
                  min={0}
                  max={BAR_END + 1}
                  step={0.25}
                  onChange={v =>
                    setEm(
                      id,
                      { burstAt: v - 1, start: Math.min(e.start, v - 1.25), end: Math.max(e.end, v - 1 + 1) },
                      'ba' + id,
                    )
                  }
                />
              ) : (
                <ParamRow key={p.key} path={`em:${id}.${p.key}`} />
              ),
            )}
        </Section>
      ))}
    </>
  );
}
const EASE_BUTTONS: [preset: EasePreset | 'hold', label: string, shortcut: string][] = [
  ['easy', 'Easy ease', 'F9'],
  ['in', 'Ease in', 'Shift+F9'],
  ['out', 'Ease out', 'Ctrl+Shift+F9'],
  ['smooth', 'Smooth', ''],
  ['linear', 'Linear', ''],
  ['hold', 'Hold', ''],
];
/* a tiny picture of the curve between this key and the next, so the ease is visible while you shape it */
function EasePreview({ o, i, interp }: { o: number; i: number; interp: Interp }) {
  const W = 120,
    H = 44,
    pts: string[] = [];
  for (let s = 0; s <= 1.0001; s += 1 / 40) {
    const x = 6 + s * (W - 12);
    let y: number;
    if (interp === 'hold') y = s < 1 ? 0 : 1;
    else if (interp === 'linear') y = s;
    else {
      const x1 = o,
        x2 = 1 - i;
      let lo = 0,
        hi = 1;
      for (let n = 0; n < 20; n++) {
        const m = (lo + hi) / 2,
          bx = 3 * (1 - m) * (1 - m) * m * x1 + 3 * (1 - m) * m * m * x2 + m * m * m;
        if (bx < s) lo = m;
        else hi = m;
      }
      const m = (lo + hi) / 2;
      y = 3 * (1 - m) * m * m + m * m * m;
    }
    pts.push(`${x.toFixed(1)},${(H - 6 - y * (H - 12)).toFixed(1)}`);
  }
  return (
    <svg className="easeprev" width={W} height={H}>
      <polyline points={pts.join(' ')} />
    </svg>
  );
}
function KeyPanel({ ids }: { ids: string[] }) {
  const P = useProject(p => p),
    setKeyFields = useStudio(s => s.setKeyFields),
    setKeysEase = useStudio(s => s.setKeysEase),
    deleteKeys = useStudio(s => s.deleteKeys),
    nudgeKeys = useStudio(s => s.nudgeKeys),
    copyKeys = useStudio(s => s.copyKeys);
  const items = (ids || []).map(id => findKey(P, id)).filter(f => f !== null);
  if (!items.length)
    return (
      <div className="empty">
        Select keyframes in the timeline: click a diamond, Shift-click to add, or drag a box around several.
      </div>
    );
  const actions = (
    <>
      <div className="btnrow">
        {EASE_BUTTONS.map(([k, l, sc]) => (
          <button
            key={k}
            className="pill"
            title={sc ? `${l} (${sc})` : l}
            onClick={() =>
              setKeysEase(
                items.map(x => x.k.id),
                k,
              )
            }
          >
            {l}
          </button>
        ))}
      </div>
      <div className="btnrow">
        <button
          className="pill"
          title="Move one beat earlier (Alt+←)"
          onClick={() =>
            nudgeKeys(
              items.map(x => x.k.id),
              -0.25,
            )
          }
        >
          ← beat
        </button>
        <button
          className="pill"
          title="Move one beat later (Alt+→)"
          onClick={() =>
            nudgeKeys(
              items.map(x => x.k.id),
              0.25,
            )
          }
        >
          beat →
        </button>
        <button
          className="pill"
          title="Copy (Ctrl+C), then paste at the playhead with Ctrl+V"
          onClick={() => copyKeys(items.map(x => x.k.id))}
        >
          Copy
        </button>
        <button className="pill danger" onClick={() => deleteKeys(items.map(x => x.k.id))}>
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
  const { path, k } = items[0],
    spec = paramSpec(path),
    id = k.id;
  const easeName: EasePreset | 'hold' | 'custom' =
    k.interp === 'hold'
      ? 'hold'
      : k.interp === 'linear'
        ? 'linear'
        : (
            (Object.entries(EASES) as [EasePreset, (typeof EASES)[EasePreset]][]).find(
              ([, e]) => Math.abs(e.o - k.o) < 0.01 && Math.abs(e.i - k.i) < 0.01,
            ) || ['custom']
          )[0];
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
