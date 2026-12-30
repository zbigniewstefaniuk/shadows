import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useStudio, useProject, studio } from '../../store.ts';
import { seek, useCompiled } from '../../runtime.ts';
import { BAR_START, BAR_END, barT, tBar, fmtBar, fmt, DUR, clamp } from '../../model/song.ts';
import { tearShare, type Compiled } from '../../model/derive.ts';
import type { Key } from '../../model/types.ts';
import { keysInBox, startBoxSelect } from './box-select.ts';
import { strokeCurve, type LaneView } from './canvas.ts';
import { LaneCanvas, type DrawLane } from './lane-canvas.tsx';
import { NO_KEYS, atBar, type Box, type ClientPoint } from './layout.ts';
import { followPointer, lanePoint } from './pointer.ts';
import { SelectionBox } from './selection-box.tsx';
import { LaneHead } from './lane-head.tsx';
import { useTimeline } from './timeline-context.ts';
import { useKeyActions } from './use-key-actions.ts';
import { useLaneFold, useSelectedKeyIds } from './use-timeline-state.ts';
import { AIR_MAX, AIR_PLOT_HEIGHT, AIR_TIP_WIDTH, AIR_TOP, CURVE_STEP_PX, LANE_HEIGHT } from '../../constants.ts';

const airY = (v: number) => AIR_TOP + (1 - clamp(v / AIR_MAX, 0, 1.05)) * AIR_PLOT_HEIGHT;
const airV = (y: number) => clamp((1 - (y - AIR_TOP) / AIR_PLOT_HEIGHT) * AIR_MAX, 0, 150);
const songTime = (bar: number) => clamp(barT(bar), 0, DUR);

function drawAir(ctx: CanvasRenderingContext2D, view: LaneView, compiled: Compiled) {
  const { toX, toBar, from, to } = view;
  ctx.strokeStyle = 'rgba(255,255,255,.05)';
  for (const v of [25, 50, 75, 100]) {
    ctx.beginPath();
    ctx.moveTo(from, airY(v));
    ctx.lineTo(to, airY(v));
    ctx.stroke();
  }
  const songStart = toX(BAR_START);
  const skipped = Math.max(0, Math.floor((from - songStart) / CURVE_STEP_PX)) * CURVE_STEP_PX;
  const end = Math.min(toX(BAR_END), to);
  for (let px = songStart + skipped; px <= end; px += CURVE_STEP_PX) {
    const t = songTime(toBar(px));
    const speed = compiled.speedAt(t);
    const grip = compiled.val('grip', t);
    const wind = compiled.val('wind', t);
    ctx.fillStyle = 'rgba(100,210,255,.10)';
    ctx.fillRect(px, airY(wind), CURVE_STEP_PX, airY(0) - airY(wind));
    if (speed > grip) {
      ctx.fillStyle = 'rgba(255,69,58,.35)';
      ctx.fillRect(px, airY(speed), CURVE_STEP_PX, airY(grip) - airY(speed));
    }
  }
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = 'rgba(100,210,255,.85)';
  strokeCurve(ctx, view, bar => compiled.val('wind', songTime(bar)), airY);
  ctx.strokeStyle = 'rgba(255,69,58,.9)';
  ctx.setLineDash([5, 4]);
  strokeCurve(ctx, view, bar => compiled.val('grip', songTime(bar)), airY);
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(242,242,247,.95)';
  strokeCurve(ctx, view, bar => compiled.speedAt(songTime(bar)), airY);
}

function airReadout(compiled: Compiled, t: number, gripVar: number) {
  const speed = compiled.speedAt(t);
  const grip = compiled.val('grip', t);
  const wind = compiled.val('wind', t);
  const share = tearShare(speed, grip, gripVar, compiled.val('tearMax', t));
  return `${fmt(t)} · bar ${fmtBar(tBar(t))} — air ${Math.round(speed)} mph · fall-off ${Math.round(grip)} · wind ${Math.round(wind)} · ${share > 0 ? Math.round(share * 100) + '% tearing off' : 'all holding'}`;
}

interface Hover {
  x: number;
  tipX: number;
  t: number;
  over: 'fall-off' | 'background';
}

export function AirLane() {
  const { axisRef } = useTimeline();
  const compiled = useCompiled(s => s.latest);
  const selected = new Set(useSelectedKeyIds());
  const fold = useLaneFold('airLane');
  const keys = useProject(p => p.anim.wind ?? NO_KEYS);
  const gripVar = useProject(p => p.scene.gripVar);
  const selectKeys = useStudio(s => s.selectKeys);
  const addKeyAt = useStudio(s => s.addKeyAt);
  const setParam = useStudio(s => s.setParam);
  const laneRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<Hover | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  const draw: DrawLane = (ctx, view) => {
    if (compiled) drawAir(ctx, view, compiled);
  };
  const toLocal = (e: ClientPoint) => lanePoint(laneRef.current, e, 'air lane');
  const timeAt = (x: number) => songTime(axisRef.current.toBar(x));
  const nearGrip = (x: number, y: number) => compiled && Math.abs(y - airY(compiled.val('grip', timeAt(x)))) < 7;
  const onBackgroundDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const from = toLocal(e);
    const [x0, y0] = from;
    const t0 = Math.min(timeAt(x0), DUR - 0.01);
    const add = e.shiftKey;
    if (nearGrip(x0, y0)) {
      const tag = 'grip' + x0;
      const move = (ev: PointerEvent) => {
        const [, y1] = toLocal(ev);
        const fallOff = Math.round(airV(y1));
        setParam('grip', fallOff, t0, tag);
        studio().setDrag({
          x: ev.clientX,
          y: ev.clientY,
          title: 'Fall-off speed',
          text: fallOff + ' mph',
          delta: 'particles tear off above this air speed',
        });
      };
      followPointer(move, () => studio().setDrag(null));
      return;
    }
    startBoxSelect({
      from,
      toLocal,
      setBox,
      onClick: () => {
        if (!add) selectKeys([], null);
        seek(t0);
      },
      onSelect: chosen => selectKeys(keysInBox(keys, chosen, axisRef.current.toX, airY), 'wind', add),
    });
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.buttons) return;
    const [x, y] = toLocal(e);
    setHover({
      x,
      tipX: clamp(x + 12, 0, axisRef.current.width - AIR_TIP_WIDTH),
      t: timeAt(x),
      over: nearGrip(x, y) ? 'fall-off' : 'background',
    });
  };
  return (
    <div
      className="lane air"
      ref={laneRef}
      style={{ height: LANE_HEIGHT.air, cursor: hover?.over === 'fall-off' ? 'ns-resize' : 'default' }}
      onPointerDown={onBackgroundDown}
      onPointerMove={onMove}
      onPointerLeave={() => setHover(null)}
      onDoubleClick={e => {
        const [x, y] = toLocal(e);
        if (!nearGrip(x, y)) addKeyAt('wind', barT(axisRef.current.toBar(x)), Math.round(airV(y)));
      }}
    >
      <LaneHead
        title="Air"
        tone="air"
        meta={
          <span className="lh-legend">
            <i className="lg-white" />
            speed <i className="lg-red" />
            fall-off <i className="lg-blue" />
            wind
          </span>
        }
        hint="Air speed (white) · fall-off (red, drag it) · wind (blue, double-click to add a key) · red fill = particles tearing off · click the name to fold the lane"
        fold={fold}
      />
      <LaneCanvas height={LANE_HEIGHT.air} draw={draw} />
      {keys.map(key => (
        <WindKey key={key.id} keyframe={key} state={selected.has(key.id) ? 'selected' : 'idle'} />
      ))}
      {hover && compiled && (
        <div className="airtip" style={{ left: hover.tipX }}>
          {airReadout(compiled, hover.t, gripVar)}
        </div>
      )}
      {hover && <div className="hoverline" style={{ left: hover.x }} />}
      {box && <SelectionBox box={box} />}
    </div>
  );
}

function WindKey({ keyframe: { id, t, v }, state }: { keyframe: Key; state: 'selected' | 'idle' }) {
  const { press, openKeyMenu } = useKeyActions('wind');
  return (
    <div
      className={'key wind' + (state === 'selected' ? ' on' : '')}
      style={{ left: atBar(t), top: airY(v) }}
      title={`Wind · bar ${fmtBar(t)} · ${Math.round(v)} mph`}
      onPointerDown={e => press(e, id, { valuePerPx: AIR_MAX / AIR_PLOT_HEIGHT })}
      onContextMenu={e => openKeyMenu(e, id)}
    />
  );
}
