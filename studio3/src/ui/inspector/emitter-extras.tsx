import { usePlay, useStudio } from '../../store.ts';
import { ColorStopsEditor, CurveEditor } from './life-curves.tsx';
import { SubjectPicker } from './subject-picker.tsx';
import { useCompiled } from '../../runtime.ts';
import { barT, clamp, fmt } from '../../model/song.ts';
import { followShare, isOnPicture, type CompiledEmitter } from '../../model/compile-emitters.ts';
import type { Emitter } from '../../model/types.ts';
import { TABLE_HZ } from '../../constants.ts';

const rounded = (count: number) => (count < 1000 ? `${Math.round(count)}` : `${Math.round(count / 1000)}k`);

const followNoun = (e: Emitter) => {
  if (e.rateSource === 'camera') return 'camera';
  return e.rateSource === 'path' && !isOnPicture(e) ? 'emitter' : 'picture';
};

function activityText(e: Emitter, compiled: CompiledEmitter) {
  const { live, slots, children, burstSeconds, burstGroups, tBurst, t1 } = compiled;
  const isBurst = e.mode === 'explode';
  if (!live.length)
    return e.rateSource === 'manual'
      ? 'Never emits in this range (rate is 0).'
      : `Never ${isBurst ? 'fires' : 'emits'}: the ${followNoun(e)} stays under ${e.rateStartMph} mph in this range.`;
  const born = children ? ` · ${rounded(slots * children)} more born from them` : '';
  if (isBurst) {
    const bursts = burstSeconds > 0 ? Math.floor((t1 - tBurst) / burstSeconds) + 1 : 1;
    const each = `${rounded(slots / burstGroups)} particles${bursts > 1 ? ' each' : ''}`;
    return `${bursts === 1 ? 'One burst' : `${bursts} bursts, first`} at ${fmt(live[0].from)} · ${each}${born}`;
  }
  const seconds = live.reduce((sum, { from, to }) => sum + (to - from), 0);
  const times = live.length === 1 ? 'once' : `${live.length} times`;
  return `Live ${times} · ${seconds.toFixed(1)} s · up to ${rounded(slots)} particles${born}`;
}

export function Activity({ e }: { e: Emitter }) {
  const t = usePlay(s => Math.round(s.t * 10) / 10);
  const compiled = useCompiled(s => s.latest?.emitters.find(({ id }) => id === e.id));
  if (!e.enabled) return <div className="activity off">Off: not drawn.</div>;
  if (!compiled) return <div className="activity">Compiling…</div>;
  const { live, rates, followSpeed, slots, wantedSlots, samples, children } = compiled;
  const t0 = barT(e.start);
  const t1 = barT(e.end);
  const span = Math.max(t1 - t0, 1e-3);
  const at = (time: number) => `${clamp((time - t0) / span, 0, 1) * 100}%`;
  const inRange = t >= t0 && t <= t1;
  const isLive = live.some(({ from, to }) => t >= from && t <= to);
  const moment = Math.round(clamp(t * TABLE_HZ, 0, rates.length - 1));
  const rateNow = Math.round(rates[moment]);
  const speedNow = Math.round(followSpeed?.[moment] ?? 0);
  const showsRate = e.rateSource !== 'manual' && e.mode === 'continuous' && live.length > 0 && inRange;
  const cost = [samples > 1 ? 'the trail' : '', children ? 'the particles they give birth to' : ''].filter(Boolean);
  return (
    <div className={'activity' + (isLive ? ' live' : '')}>
      <div className="act-bar" title="The emitter's bar range; bright = particles alive (the GPU skips it elsewhere)">
        {live.map(({ from, to }) => (
          <i key={from} style={{ left: at(from), width: `calc(${at(to)} - ${at(from)} + 2px)` }} />
        ))}
        {inRange && <b style={{ left: at(t) }} />}
      </div>
      <div className="act-text">
        <span>{activityText(e, compiled)}</span>
        {showsRate && (
          <span className={rateNow > 0 ? undefined : 'warn'}>
            Now {rateNow}/s: the {followNoun(e)} moves at {speedNow} mph, full rate comes at{' '}
            {Math.max(e.rateStartMph, e.rateFullMph)} mph.
          </span>
        )}
        {wantedSlots > slots && (
          <span className="warn">
            Asks for {rounded(wantedSlots)} particles at once, {rounded(slots)} fit. Lower the rate, the burst or the
            life{cost.length > 0 && `, or shorten ${cost.join(' and ')}`}.
          </span>
        )}
      </div>
    </div>
  );
}

export function RateFollow({ e }: { e: Emitter }) {
  const t = usePlay(s => Math.round(s.t * 15) / 15);
  const ce = useCompiled(s => s.latest?.emitters.find(({ id }) => id === e.id));
  const speeds = ce?.followSpeed ?? null;
  const sampleAt = (time: number) => (speeds ? speeds[Math.floor(clamp(time * TABLE_HZ, 0, speeds.length - 1))] : 0);
  const speed = sampleAt(t);
  const lo = e.rateStartMph;
  const hi = Math.max(e.rateFullMph, lo);
  const share = followShare(speed, e);
  const t0 = barT(e.start);
  const t1 = barT(e.end);
  const width = 220;
  const height = 44;
  const pts: number[] = [];
  let top = Math.max(hi * 1.25, 40);
  if (speeds) {
    for (let i = 0; i <= 110; i++) pts.push(sampleAt(t0 + ((t1 - t0) * i) / 110));
    top = Math.max(top, ...pts);
  }
  const y = (mph: number) => height - (clamp(mph, 0, top) / top) * (height - 2) - 1;
  const line = pts.map((v, i) => `${((i / 110) * width).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const head = clamp((t - t0) / Math.max(t1 - t0, 1e-3), 0, 1) * width;
  const scale = (mph: number) => `${clamp(mph / top, 0, 1) * 100}%`;
  return (
    <div className="tearmeter speedcheck">
      <div className="tm-head">
        <span>Speed checker · {followNoun(e)}</span>
        <b className={share > 0 ? 'hot' : ''}>
          {Math.round(speed)} mph
          {share > 0 ? ` · emitting ${Math.round(share * 100)}%` : ' · holding on'}
        </b>
      </div>
      <div className="tm-bar" title={`Emission ramps in from ${lo} to ${hi} mph`}>
        <div className="tm-grip" style={{ left: scale(lo), width: scale(Math.max(hi - lo, 0.6)) }} />
        <div className="tm-speed" style={{ left: scale(speed) }} />
      </div>
      <svg className="sc-graph" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
        <rect x="0" y="0" width={width} height={y(lo)} className="sc-zone" />
        <line x1="0" x2={width} y1={y(lo)} y2={y(lo)} className="sc-thr" />
        <polyline points={line} />
        <line x1={head} x2={head} y1="0" y2={height} className="sc-head" />
      </svg>
      <div className="tm-legend">
        <span>bar {e.start + 1}</span>
        <span>
          starts at {lo} mph · full at {hi} mph
        </span>
        <span>bar {e.end + 1}</span>
      </div>
    </div>
  );
}

export function EmitterCurve({ e, field, axis }: { e: Emitter; field: 'sizeCurve' | 'opacityCurve'; axis: string }) {
  const setEmitter = useStudio(s => s.setEmitter);
  return (
    <CurveEditor curve={e[field]} axis={axis} onChange={curve => setEmitter(e.id, { [field]: curve }, field + e.id)} />
  );
}

export function EmitterColorStops({ e, field }: { e: Emitter; field: 'colorStops' | 'childStops' }) {
  const setEmitter = useStudio(s => s.setEmitter);
  return (
    <ColorStopsEditor
      stops={e[field]}
      firstFromPicture={field === 'colorStops' && e.colorMode === 'layerRamp'}
      onChange={stops => setEmitter(e.id, { [field]: stops }, field + e.id)}
    />
  );
}

export function EmitterPicture({ e }: { e: Emitter }) {
  const setEmitter = useStudio(s => s.setEmitter);
  return (
    <SubjectPicker
      key={e.id}
      label="Picture"
      subject={e.subject}
      offers={['photo']}
      onChange={subject => setEmitter(e.id, { subject })}
    />
  );
}
