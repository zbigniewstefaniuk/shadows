import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useStudio, useProject, studio } from '../../store.ts';
import { runtime, seek } from '../../runtime.ts';
import { BAR_START, BAR_END, barT, tBar, fmtBar, fmt, DUR, clamp } from '../../model/song.ts';
import { tearShare, type Compiled } from '../../model/derive.ts';
import { keysInBox, startBoxSelect } from './box-select.ts';
import { prepCanvas, strokeCurve } from './canvas.ts';
import { clickKey, startKeyDrag } from './key-drag.ts';
import { NO_KEYS, type Box, type ClientPoint, type NumFn } from './layout.ts';
import { followPointer, lanePoint } from './pointer.ts';
import { SelectionBox } from './selection-box.tsx';
import { LaneHead } from './lane-head.tsx';
import { useTimeline } from './timeline-context.ts';
import { useLaneFold, useSelectedKeyIds } from './use-timeline-state.ts';
import { AIR_MAX, AIR_PLOT_HEIGHT, AIR_TOP, LANE_HEIGHT } from '../../constants.ts';

const airY = (v: number) => AIR_TOP + (1 - clamp(v / AIR_MAX, 0, 1.05)) * AIR_PLOT_HEIGHT;
const airV = (y: number) => clamp((1 - (y - AIR_TOP) / AIR_PLOT_HEIGHT) * AIR_MAX, 0, 150);

function drawAir(ctx: CanvasRenderingContext2D, compiled: Compiled, toX: NumFn, toBar: NumFn, width: number) {
  const tAt = (px: number) => clamp(barT(toBar(px)), 0, DUR);
  ctx.strokeStyle = 'rgba(255,255,255,.05)';
  for (const v of [25, 50, 75, 100]) {
    ctx.beginPath();
    ctx.moveTo(0, airY(v));
    ctx.lineTo(width, airY(v));
    ctx.stroke();
  }
  for (let px = toX(BAR_START); px <= toX(BAR_END); px += 2) {
    const t = tAt(px);
    const speed = compiled.speedAt(t);
    const grip = compiled.val('grip', t);
    const wind = compiled.val('wind', t);
    ctx.fillStyle = 'rgba(100,210,255,.10)';
    ctx.fillRect(px, airY(wind), 2, airY(0) - airY(wind));
    if (speed > grip) {
      ctx.fillStyle = 'rgba(255,69,58,.35)';
      ctx.fillRect(px, airY(speed), 2, airY(grip) - airY(speed));
    }
  }
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = 'rgba(100,210,255,.85)';
  strokeCurve(ctx, toX, toBar, b => compiled.val('wind', clamp(barT(b), 0, DUR)), airY);
  ctx.strokeStyle = 'rgba(255,69,58,.9)';
  ctx.setLineDash([5, 4]);
  strokeCurve(ctx, toX, toBar, b => compiled.val('grip', clamp(barT(b), 0, DUR)), airY);
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(242,242,247,.95)';
  strokeCurve(ctx, toX, toBar, b => compiled.speedAt(clamp(barT(b), 0, DUR)), airY);
}

function airReadout(compiled: Compiled, t: number, gripVar: number) {
  const speed = compiled.speedAt(t);
  const grip = compiled.val('grip', t);
  const wind = compiled.val('wind', t);
  const share = tearShare(speed, grip, gripVar, compiled.val('tearMax', t));
  return `${fmt(t)} · bar ${fmtBar(tBar(t))} — air ${Math.round(speed)} mph · fall-off ${Math.round(grip)} · wind ${Math.round(wind)} · ${share > 0 ? Math.round(share * 100) + '% tearing off' : 'all holding'}`;
}

export function AirLane() {
  const { toX, toBar, width, pxPerBar, openKeyMenu } = useTimeline();
  const selectedKeyIds = useSelectedKeyIds();
  const fold = useLaneFold('airLane');
  const anim = useProject(p => p.anim);
  const clips = useProject(p => p.clips);
  const grip = useProject(p => p.scene.grip);
  const wind = useProject(p => p.scene.wind);
  const faceCam = useProject(p => p.scene.faceCam);
  const windDir = useProject(p => p.scene.windDir);
  const windElev = useProject(p => p.scene.windElev);
  const keys = anim.wind || NO_KEYS;
  const selectKeys = useStudio(s => s.selectKeys);
  const addKeyAt = useStudio(s => s.addKeyAt);
  const setParam = useStudio(s => s.setParam);
  const gripVar = useProject(p => p.scene.gripVar);
  const cameraMode = useProject(p => p.scene.camMode);
  const targetLayout = useProject(p => p.scene.targetLayout);
  const targetSpacing = useProject(p => p.scene.targetSpacing);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const laneRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<{ x: number; y: number; near: boolean | null } | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const compiled = runtime.compiled;
      const scene = compiled && compiled.project.scene;
      const ready =
        compiled &&
        scene &&
        compiled.project.anim === anim &&
        compiled.project.clips === clips &&
        scene.grip === grip &&
        scene.wind === wind &&
        scene.faceCam === faceCam &&
        scene.camMode === cameraMode &&
        scene.targetLayout === targetLayout &&
        scene.targetSpacing === targetSpacing &&
        scene.windDir === windDir &&
        scene.windElev === windElev;
      if (!ready) {
        raf = requestAnimationFrame(draw);
        return;
      }
      if (!canvasRef.current) return;
      drawAir(prepCanvas(canvasRef.current, width, LANE_HEIGHT.air), compiled, toX, toBar, width);
    };
    const delay = studio().drag ? setTimeout(draw, 80) : 0;
    if (!delay) draw();
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(delay);
    };
  }, [anim, clips, grip, wind, faceCam, cameraMode, targetLayout, targetSpacing, windDir, windElev, toX, toBar, width]);
  const toLocal = (e: ClientPoint) => lanePoint(laneRef.current, e, 'air lane');
  const nearGrip = (x: number, y: number) =>
    runtime.compiled && Math.abs(y - airY(runtime.compiled.val('grip', clamp(barT(toBar(x)), 0, DUR)))) < 7;
  const onBackgroundDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const from = toLocal(e);
    const [x0, y0] = from;
    const t0 = clamp(barT(toBar(x0)), 0, DUR - 0.01);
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
      onSelect: selected => selectKeys(keysInBox(keys, selected, toX, airY), 'wind', add),
    });
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.buttons) return;
    const [x, y] = toLocal(e);
    setHover({ x, y, near: nearGrip(x, y) });
  };
  const tip =
    hover && runtime.compiled
      ? { x: hover.x, text: airReadout(runtime.compiled, clamp(barT(toBar(hover.x)), 0, DUR), gripVar) }
      : null;
  return (
    <div
      className="lane air"
      ref={laneRef}
      style={{ height: LANE_HEIGHT.air, cursor: hover && hover.near ? 'ns-resize' : 'default' }}
      onPointerDown={onBackgroundDown}
      onPointerMove={onMove}
      onPointerLeave={() => setHover(null)}
      onDoubleClick={e => {
        const [x, y] = toLocal(e);
        if (!nearGrip(x, y)) addKeyAt('wind', barT(toBar(x)), Math.round(airV(y)));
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
      <canvas className="curve" ref={canvasRef} />
      {keys.map(k => {
        const on = selectedKeyIds.includes(k.id);
        return (
          <div
            key={k.id}
            className={'key wind' + (on ? ' on' : '')}
            style={{ left: toX(k.t), top: airY(k.v) }}
            title={`Wind · bar ${fmtBar(k.t)} · ${Math.round(k.v)} mph`}
            onPointerDown={e => {
              if (e.button !== 0) return;
              e.stopPropagation();
              const click = clickKey(selectedKeyIds, k.id, e);
              selectKeys(click.ids, 'wind');
              if (click.drag)
                startKeyDrag({
                  event: e,
                  ids: click.ids,
                  anchorId: k.id,
                  valuePath: 'wind',
                  pxPerBar,
                  valuePerPx: AIR_MAX / AIR_PLOT_HEIGHT,
                });
            }}
            onContextMenu={e => {
              e.preventDefault();
              e.stopPropagation();
              const ids = on ? selectedKeyIds : [k.id];
              selectKeys(ids, 'wind');
              openKeyMenu(e.clientX, e.clientY, ids, k.id);
            }}
          />
        );
      })}
      {tip && (
        <div className="airtip" style={{ left: clamp(tip.x + 12, 0, width - 360) }}>
          {tip.text}
        </div>
      )}
      {hover && <div className="hoverline" style={{ left: hover.x }} />}
      {box && <SelectionBox box={box} />}
    </div>
  );
}
