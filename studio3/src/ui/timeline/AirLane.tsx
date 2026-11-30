/* ---------- air speed: measured speed vs fall-off (draggable) and wind (keys), red where particles tear off ---------- */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useStudio, useProject, studio } from '../../store.ts';
import { RT, seek } from '../../runtime.ts';
import { BAR_START, BAR_END, barT, tBar, fmtBar, fmt, DUR, clamp } from '../../model/song.ts';
import { tearShare, type Compiled } from '../../model/derive.ts';
import type { Anim, Clip } from '../../model/types.ts';
import { keysInBox, startBoxSelect } from './boxSelect.ts';
import { prepCanvas, strokeCurve } from './canvas.ts';
import { addsToSelection, keysForClick, startKeyDrag } from './keyDrag.ts';
import { LANE, NO_KEYS, type Box, type ClientPoint, type NumFn, type OpenKeyMenu } from './layout.ts';
import { followPointer, lanePoint } from './pointer.ts';
import { SelectionBox } from './SelectionBox.tsx';
import { LaneHead } from './LaneHead.tsx';

/* fixed mph scale of the air lane (module level: stable for effects) */
const AIR_TOP = 18,
  AIR_BOT = 8,
  AIR_MAX = 120,
  PLOT_HEIGHT = LANE.air - AIR_TOP - AIR_BOT;
/** mph → y */
const airY = (v: number) => AIR_TOP + (1 - clamp(v / AIR_MAX, 0, 1.05)) * PLOT_HEIGHT;
/** y → mph */
const airV = (y: number) => clamp((1 - (y - AIR_TOP) / PLOT_HEIGHT) * AIR_MAX, 0, 150);

/** draws the lane: grid, wind fill, red tear-off fill, then the wind, fall-off (dashed) and air speed curves */
function drawAir(ctx: CanvasRenderingContext2D, C: Compiled, toX: NumFn, toBar: NumFn, width: number) {
  const tAt = (px: number) => clamp(barT(toBar(px)), 0, DUR);
  ctx.strokeStyle = 'rgba(255,255,255,.05)';
  for (const v of [25, 50, 75, 100]) {
    ctx.beginPath();
    ctx.moveTo(0, airY(v));
    ctx.lineTo(width, airY(v));
    ctx.stroke();
  }
  for (let px = toX(BAR_START); px <= toX(BAR_END); px += 2) {
    const t = tAt(px),
      speed = C.speedAt(t),
      grip = C.val('grip', t),
      wind = C.val('wind', t);
    ctx.fillStyle = 'rgba(100,210,255,.10)';
    ctx.fillRect(px, airY(wind), 2, airY(0) - airY(wind));
    if (speed > grip) {
      ctx.fillStyle = 'rgba(255,69,58,.35)';
      ctx.fillRect(px, airY(speed), 2, airY(grip) - airY(speed));
    }
  }
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = 'rgba(100,210,255,.85)';
  strokeCurve(ctx, toX, toBar, b => C.val('wind', clamp(barT(b), 0, DUR)), airY);
  ctx.strokeStyle = 'rgba(255,69,58,.9)';
  ctx.setLineDash([5, 4]);
  strokeCurve(ctx, toX, toBar, b => C.val('grip', clamp(barT(b), 0, DUR)), airY);
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(242,242,247,.95)';
  strokeCurve(ctx, toX, toBar, b => C.speedAt(clamp(barT(b), 0, DUR)), airY);
}

/** the hover readout at time t */
function airReadout(C: Compiled, t: number, gripVar: number) {
  const speed = C.speedAt(t),
    grip = C.val('grip', t),
    wind = C.val('wind', t),
    share = tearShare(speed, grip, gripVar);
  return `${fmt(t)} · bar ${fmtBar(tBar(t))} — air ${Math.round(speed)} mph · fall-off ${Math.round(grip)} · wind ${Math.round(wind)} · ${share > 0 ? Math.round(share * 100) + '% tearing off' : 'all holding'}`;
}

export function AirLane({
  anim,
  clips,
  grip,
  wind,
  faceCam,
  windDir,
  windElev,
  toX,
  toBar,
  width,
  selectedKeyIds,
  openKeyMenu,
  onCollapse,
}: {
  anim: Anim;
  clips: Clip[];
  grip: number;
  wind: number;
  faceCam: boolean;
  windDir: number;
  windElev: number;
  toX: NumFn;
  toBar: NumFn;
  width: number;
  selectedKeyIds: string[];
  openKeyMenu: OpenKeyMenu;
  /** fold the lane back to one line */
  onCollapse: () => void;
}) {
  const keys = anim.wind || NO_KEYS;
  const selectKeys = useStudio(s => s.selectKeys),
    addKeyAt = useStudio(s => s.addKeyAt),
    setParam = useStudio(s => s.setParam),
    gripVar = useProject(p => p.scene.gripVar);
  const canvasRef = useRef<HTMLCanvasElement>(null),
    laneRef = useRef<HTMLDivElement>(null),
    /** pointer position while hovering; `near` = over the fall-off line */
    [hover, setHover] = useState<{ x: number; y: number; near: boolean | null } | null>(null),
    [box, setBox] = useState<Box | null>(null);
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const C = RT.C,
        scene = C && C.P.scene;
      // wait until the compiled data matches exactly what this lane shows (compiles run once per frame)
      const ready =
        C &&
        scene &&
        C.P.anim === anim &&
        C.P.clips === clips &&
        scene.grip === grip &&
        scene.wind === wind &&
        scene.faceCam === faceCam &&
        scene.windDir === windDir &&
        scene.windElev === windElev;
      if (!ready) {
        raf = requestAnimationFrame(draw);
        return;
      }
      if (!canvasRef.current) return;
      drawAir(prepCanvas(canvasRef.current, width, LANE.air), C, toX, toBar, width);
    };
    // while something is being dragged, redraw once the pointer pauses instead of on every pixel of movement
    const delay = studio().drag ? setTimeout(draw, 80) : 0;
    if (!delay) draw();
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(delay);
    };
  }, [anim, clips, grip, wind, faceCam, windDir, windElev, toX, toBar, width]);
  const toLocal = (e: ClientPoint) => lanePoint(laneRef.current, e, 'air lane');
  /** within 7 px of the fall-off line */
  const nearGrip = (x: number, y: number) =>
    RT.C && Math.abs(y - airY(RT.C.val('grip', clamp(barT(toBar(x)), 0, DUR)))) < 7;
  const onBackgroundDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const from = toLocal(e),
      [x0, y0] = from,
      t0 = clamp(barT(toBar(x0)), 0, DUR - 0.01),
      add = e.shiftKey;
    if (nearGrip(x0, y0)) {
      // drag the fall-off line (sets the key at this time if fall-off is animated)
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
    /* otherwise: a click seeks (and clears the selection unless Shift), a drag box-selects wind keys */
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
    hover && RT.C ? { x: hover.x, text: airReadout(RT.C, clamp(barT(toBar(hover.x)), 0, DUR), gripVar) } : null;
  return (
    <div
      className="lane air"
      ref={laneRef}
      style={{ height: LANE.air, cursor: hover && hover.near ? 'ns-resize' : 'default' }}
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
        open
        onToggle={onCollapse}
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
              const ids = keysForClick(selectedKeyIds, k.id, addsToSelection(e));
              selectKeys(ids, 'wind');
              startKeyDrag(e, ids, 'wind', toX, AIR_MAX / PLOT_HEIGHT);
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
