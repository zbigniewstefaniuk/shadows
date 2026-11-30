import { useEffect, useState } from 'react';
import { useStudio, usePlay } from '../../store.ts';
import { runtime } from '../../runtime.ts';
import { COLOR_RAMPS, SIZE_RAMPS } from '../../model/project.ts';
import { barT, clamp, fmt } from '../../model/song.ts';

import type { Emitter, LifeEase } from '../../model/types.ts';
import { EMITTER_POOL_MAX, TABLE_HZ } from '../../constants.ts';

const lifeEase = (a: number, k: LifeEase) =>
  k === 'smooth' ? a * a * (3 - 2 * a) : k === 'in' ? a * a : k === 'out' ? 1 - (1 - a) * (1 - a) : a;
const seg3 = (a: number, m: number, k: LifeEase): [number, number] => {
  m = clamp(m, 0.01, 0.99);
  return a < m ? [0, lifeEase(a / m, k)] : [1, lifeEase((a - m) / (1 - m), k)];
};
const SIZE_SHAPES: Record<Exclude<Emitter['sizeLife'], 'ramp'>, (a: number) => number> = {
  constant: () => 1,
  grow: a => 0.3 + 0.7 * a,
  shrink: a => 1 - 0.85 * a,
  pulse: a => Math.sqrt(Math.max(Math.sin(Math.PI * a), 0)),
};
const sizeAt = (e: Emitter, a: number) => {
  if (e.sizeLife !== 'ramp') return (SIZE_SHAPES[e.sizeLife] ?? SIZE_SHAPES.constant)(a);
  const [s, u] = seg3(a, e.sizeMid / 100, e.sizeEase);
  return s === 0 ? (e.sizeA + (e.sizeM - e.sizeA) * u) / 100 : (e.sizeM + (e.sizeB - e.sizeM) * u) / 100;
};
const hexLin = (h: string) => {
  const n = parseInt(h.replace('#', ''), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(c => Math.pow(c / 255, 2.2));
};
const linHex = (c: number[]) =>
  '#' +
  c
    .map(x =>
      Math.round(Math.pow(clamp(x, 0, 1), 1 / 2.2) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
const mixLin = (a: number[], b: number[], u: number) => a.map((x, i) => x + (b[i] - x) * u);
const colorAt = (e: Emitter, a: number) => {
  const startColor = e.colorMode === 'layerRamp' ? hexLin('#8a8a8a') : hexLin(e.color);
  const endColor = hexLin(e.color2);
  const midColor = hexLin(e.color3);
  if (e.colStops === '3') {
    const [s, u] = seg3(a, e.colMid / 100, e.colEase);
    return linHex(s === 0 ? mixLin(startColor, midColor, u) : mixLin(midColor, endColor, u));
  }
  return linHex(mixLin(startColor, endColor, lifeEase(a, e.colEase)));
};

function useCompiled(e: Emitter) {
  const [, bump] = useState(0);
  useEffect(() => {
    const id = window.setTimeout(
      () => bump(n => n + (runtime.compiled?.emitters.some(x => x.id === e.id) ? 1 : 2)),
      160,
    );
    return () => window.clearTimeout(id);
  }, [e]);
  return runtime.compiled?.emitters.find(x => x.id === e.id) ?? null;
}
export function Activity({ e }: { e: Emitter }) {
  const t = usePlay(s => Math.round(s.t * 10) / 10);
  const ce = useCompiled(e);
  const t0 = barT(e.start);
  const t1 = barT(e.end);
  const span = Math.max(t1 - t0, 1e-3);
  if (e.enabled === false) return <div className="activity off">Off: not drawn.</div>;
  if (!ce) return <div className="activity">Compiling…</div>;
  const segs: [number, number][] = [];
  for (let k = 0; k < ce.live.length; k += 2) segs.push([ce.live[k], ce.live[k + 1]]);
  const liveSec = segs.reduce((s, [a, b]) => s + (b - a), 0);
  const x = (s: number) => `${clamp((s - t0) / span, 0, 1) * 100}%`;
  const nowLive = segs.some(([a, b]) => t >= a && t <= b);
  let peak = 0;
  for (let n = 0; n < ce.table.length / 8; n++) peak = Math.max(peak, ce.table[4 * n + 3]);
  const need = e.mode === 'explode' ? e.burst : peak * ce.maxLife * 1.05;
  const capped = need > EMITTER_POOL_MAX;
  const text = !segs.length
    ? e.trigger === 'speed'
      ? `Never fires: the layer stays under ${e.trigMph} mph in this range.`
      : 'Never emits in this range (rate is 0).'
    : e.mode === 'explode'
      ? `One burst at ${fmt(segs[0][0])} · ${Math.round(e.burst / 1000)}k particles`
      : `Live ${segs.length === 1 ? 'once' : `${segs.length} times`} · ${liveSec.toFixed(1)} s · up to ${Math.round(Math.min(EMITTER_POOL_MAX, need) / 1000)}k particles`;
  return (
    <div className={'activity' + (nowLive ? ' live' : '')}>
      <div className="act-bar" title="The emitter's bar range; bright = particles alive (the GPU skips it elsewhere)">
        {segs.map(([a, b], k) => (
          <i key={k} style={{ left: x(a), width: `calc(${x(b)} - ${x(a)} + 2px)` }} />
        ))}
        {t >= t0 && t <= t1 && <b style={{ left: x(t) }} />}
      </div>
      <div className="act-text">
        <span>{text}</span>
        {capped && (
          <span className="warn">
            Over the {EMITTER_POOL_MAX / 1024}k particle cap: some births are dropped. Lower the rate, the burst or the
            life.
          </span>
        )}
      </div>
    </div>
  );
}

export function SpeedTrigger({ e }: { e: Emitter }) {
  const t = usePlay(s => Math.round(s.t * 15) / 15);
  const compiled = runtime.compiled;
  const speed = compiled ? compiled.layerSpeedAt(t) : 0;
  const on = e.trigger === 'speed';
  const lo = e.trigMph;
  const hi = e.trigMph + e.trigRamp;
  const gate = !on ? 1 : e.trigRamp <= 0 ? (speed >= lo ? 1 : 0) : clamp((speed - lo) / e.trigRamp, 0, 1);
  const t0 = barT(e.start);
  const t1 = barT(e.end);
  const width = 220;
  const height = 44;
  const pts: number[] = [];
  let top = Math.max(hi * 1.25, 40);
  if (compiled) {
    for (let i = 0; i <= 110; i++) {
      const n = Math.floor(clamp((t0 + ((t1 - t0) * i) / 110) * TABLE_HZ, 0, compiled.tableLength - 1));
      pts.push(compiled.layerSpeed[n]);
    }
    top = Math.max(top, ...pts);
  }
  const y = (mph: number) => height - (clamp(mph, 0, top) / top) * (height - 2) - 1;
  const line = pts.map((v, i) => `${((i / 110) * width).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const head = clamp((t - t0) / Math.max(t1 - t0, 1e-3), 0, 1) * width;
  const scale = (mph: number) => `${clamp(mph / top, 0, 1) * 100}%`;
  return (
    <div className="tearmeter speedcheck">
      <div className="tm-head">
        <span>Speed checker · layer</span>
        <b className={on && gate > 0 ? 'hot' : ''}>
          {Math.round(speed)} mph
          {on ? (gate > 0 ? ` · emitting ${Math.round(gate * 100)}%` : ' · holding on') : ''}
        </b>
      </div>
      <div className="tm-bar" title={`Emission ramps in from ${lo} to ${hi} mph`}>
        {on && <div className="tm-grip" style={{ left: scale(lo), width: scale(Math.max(hi - lo, 0.6)) }} />}
        <div className="tm-speed" style={{ left: scale(speed) }} />
      </div>
      <svg className="sc-graph" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
        {on && <rect x="0" y="0" width={width} height={y(lo)} className="sc-zone" />}
        {on && <line x1="0" x2={width} y1={y(lo)} y2={y(lo)} className="sc-thr" />}
        <polyline points={line} />
        <line x1={head} x2={head} y1="0" y2={height} className="sc-head" />
      </svg>
      <div className="tm-legend">
        <span>bar {e.start + 1}</span>
        <span>{on ? `fires above ${lo} mph` : 'set "Emit when" to use it'}</span>
        <span>bar {e.end + 1}</span>
      </div>
    </div>
  );
}

export function SizeRamp({ e }: { e: Emitter }) {
  const setEmitter = useStudio(s => s.setEmitter);
  const width = 220;
  const height = 40;
  const top = Math.max(1, ...Array.from({ length: 41 }, (_, i) => sizeAt(e, i / 40)));
  const line = Array.from({ length: 81 }, (_, i) => {
    const a = i / 80;
    return `${(a * width).toFixed(1)},${(height - 2 - (sizeAt(e, a) / top) * (height - 6)).toFixed(1)}`;
  }).join(' ');
  return (
    <div className="ramp">
      <svg className="easeprev" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
        <polyline points={line} />
      </svg>
      <div className="ramp-chips">
        {SIZE_RAMPS.map(r => (
          <button
            key={r.name}
            className="pill"
            onClick={() =>
              setEmitter(e.id, { sizeLife: 'ramp', sizeA: r.v[0], sizeM: r.v[1], sizeB: r.v[2], sizeMid: r.v[3] })
            }
          >
            {r.name}
          </button>
        ))}
      </div>
    </div>
  );
}

export function ColorRamp({ e }: { e: Emitter }) {
  const setEmitter = useStudio(s => s.setEmitter);
  const ramped = e.colorMode === 'gradient' || e.colorMode === 'layerRamp';
  const stops = ramped ? Array.from({ length: 17 }, (_, i) => colorAt(e, i / 16)) : null;
  return (
    <div className="ramp">
      {stops && (
        <div
          className="ramp-bar"
          title={e.colorMode === 'layerRamp' ? 'Grey = the picture’s own colour at birth' : 'Birth → death'}
          style={{ background: `linear-gradient(90deg, ${stops.join(', ')})` }}
        />
      )}
      <div className="ramp-chips">
        {COLOR_RAMPS.map(r => (
          <button
            key={r.name}
            className="pill swatch"
            title={r.stops.join(' → ')}
            onClick={() =>
              setEmitter(e.id, {
                colorMode: e.colorMode === 'layerRamp' ? 'layerRamp' : 'gradient',
                colStops: '3',
                color: r.stops[0],
                color3: r.stops[1],
                color2: r.stops[2],
              })
            }
          >
            <i style={{ background: `linear-gradient(90deg, ${r.stops.join(', ')})` }} />
            {r.name}
          </button>
        ))}
      </div>
    </div>
  );
}
