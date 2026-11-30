/* ---------- graph editor: value curve of one parameter ---------- */
import { Fragment, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useStudio, studio } from '../../store.ts';
import { seek } from '../../runtime.ts';
import { barT, fmtBar, clamp, DUR } from '../../model/song.ts';
import { paramSpec } from '../../model/project.ts';
import { evalKeys } from '../../model/ease.ts';
import type { Emitter, Key, NumSpec } from '../../model/types.ts';
import { keysInBox, startBoxSelect } from './boxSelect.ts';
import { prepCanvas, strokeCurve } from './canvas.ts';
import { addsToSelection, startKeyDrag } from './keyDrag.ts';
import { formatValue, paramLabel } from './labels.ts';
import { LANE, NO_KEYS, type Box, type ClientPoint, type NumFn, type OpenKeyMenu } from './layout.ts';
import { followPointer, lanePoint } from './pointer.ts';
import { SelectionBox } from './SelectionBox.tsx';
import { LaneHead } from './LaneHead.tsx';
import { TrackNav } from './OverviewLane.tsx';

/* the curve is plotted between GRAPH_TOP and GRAPH_BOT px from the lane's edges */
const GRAPH_TOP = 22,
  GRAPH_BOT = 10,
  PLOT_HEIGHT = LANE.graph - GRAPH_TOP - GRAPH_BOT;
/** value → y for the value range lo…hi */
const graphY = (lo: number, hi: number) => (v: number) => GRAPH_TOP + (1 - (v - lo) / (hi - lo || 1)) * PLOT_HEIGHT;
/** the value range that shows all keys (or the static value) with some room, kept inside the parameter's limits */
function autoRange(keys: Key[], staticV: number | undefined, spec: NumSpec | null | undefined): [number, number] {
  const vals = keys.length ? keys.map(k => k.v) : [staticV ?? (spec ? spec.def : 0)];
  let lo = Math.min(...vals),
    hi = Math.max(...vals);
  const pad = Math.max((hi - lo) * 0.2, spec ? (spec.max - spec.min) * 0.03 : 0.5);
  lo -= pad;
  hi += pad;
  if (spec) {
    lo = Math.max(lo, spec.min - pad * 0.25);
    hi = Math.min(hi, spec.max + pad * 0.25);
  }
  return [lo, hi];
}
/** x of a key's ease handle: 'o' reaches toward the next key, 'i' back toward the previous one */
const handleX = (toX: NumFn, k: Key, side: 'o' | 'i', other: Key) =>
  side === 'o' ? toX(k.t) + k.o * (toX(other.t) - toX(k.t)) : toX(k.t) - k.i * (toX(k.t) - toX(other.t));

export function GraphLane({
  keys: keysIn,
  emitters,
  path,
  toX,
  toBar,
  width,
  selectedKeyIds,
  openKeyMenu,
  onCollapse,
}: {
  keys: Key[] | undefined;
  emitters: Emitter[];
  path: string;
  toX: NumFn;
  toBar: NumFn;
  width: number;
  selectedKeyIds: string[];
  openKeyMenu: OpenKeyMenu;
  /** fold the lane back to one line */
  onCollapse: () => void;
}) {
  const spec = paramSpec(path),
    keys = keysIn || NO_KEYS;
  const selectKeys = useStudio(s => s.selectKeys),
    addKeyAt = useStudio(s => s.addKeyAt),
    setKeyFields = useStudio(s => s.setKeyFields);
  const staticV = useStudio(s => Number(s.valueAt(path, 0)));
  /** the value range, held still while keys are dragged so the graph doesn't rescale under the pointer */
  const [frozenRange, setFrozenRange] = useState<[number, number] | null>(null),
    [box, setBox] = useState<Box | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null),
    laneRef = useRef<HTMLDivElement>(null);
  const [lo, hi] = frozenRange || autoRange(keys, staticV, spec && spec.type === 'num' ? spec : null);
  const toY = graphY(lo, hi),
    valueAt = (y: number) => lo + (1 - (y - GRAPH_TOP) / PLOT_HEIGHT) * (hi - lo);
  useEffect(() => {
    const yOf = graphY(lo, hi);
    if (!canvasRef.current) return;
    const ctx = prepCanvas(canvasRef.current, width, LANE.graph);
    ctx.strokeStyle = 'rgba(255,255,255,.06)';
    ctx.lineWidth = 1;
    for (const f of [0, 0.5, 1]) {
      const y = GRAPH_TOP + f * PLOT_HEIGHT;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    if (!keys.length) {
      /* not animated: a dashed line at the static value */
      ctx.strokeStyle = 'rgba(255,214,10,.35)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(0, yOf(staticV));
      ctx.lineTo(width, yOf(staticV));
      ctx.stroke();
      ctx.setLineDash([]);
      return;
    }
    ctx.strokeStyle = 'rgba(255,214,10,.9)';
    ctx.lineWidth = 1.6;
    strokeCurve(ctx, toX, toBar, b => evalKeys(keys, b), yOf);
    /* the ease handles' arms of the selected keys */
    ctx.strokeStyle = 'rgba(10,132,255,.95)';
    ctx.lineWidth = 1;
    keys.forEach((k, i) => {
      if (!selectedKeyIds.includes(k.id)) return;
      const y = yOf(k.v);
      if (i < keys.length - 1 && k.interp === 'ease') {
        ctx.beginPath();
        ctx.moveTo(toX(k.t), y);
        ctx.lineTo(handleX(toX, k, 'o', keys[i + 1]), y);
        ctx.stroke();
      }
      if (i > 0 && keys[i - 1].interp === 'ease') {
        ctx.beginPath();
        ctx.moveTo(toX(k.t), y);
        ctx.lineTo(handleX(toX, k, 'i', keys[i - 1]), y);
        ctx.stroke();
      }
    });
  }, [toX, toBar, lo, hi, keys, width, selectedKeyIds, staticV]);
  const toLocal = (e: ClientPoint) => lanePoint(laneRef.current, e, 'graph lane');
  const onKeyDown = (e: ReactPointerEvent<HTMLDivElement>, k: Key) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const add = addsToSelection(e);
    if (add && selectedKeyIds.includes(k.id)) {
      selectKeys([k.id], path, true);
      return;
    }
    const ids = selectedKeyIds.includes(k.id) ? selectedKeyIds : add ? [...selectedKeyIds, k.id] : [k.id];
    selectKeys(ids, path);
    setFrozenRange([lo, hi]);
    startKeyDrag(e, ids, path, toX, (hi - lo) / PLOT_HEIGHT, () => setFrozenRange(null));
  };
  /* drag an ease handle: its distance from the key sets the influence */
  const onHandleDown = (e: ReactPointerEvent<HTMLDivElement>, k: Key, side: 'o' | 'i', other: Key) => {
    e.stopPropagation();
    const span = Math.abs(toX(other.t) - toX(k.t)) || 1,
      tag = 'infl' + k.id + side;
    const move = (ev: PointerEvent) => {
      const [lx] = toLocal(ev);
      const influence = clamp(Math.abs(lx - toX(k.t)) / span, 0.01, 1);
      setKeyFields(k.id, side === 'o' ? { o: influence } : { i: influence }, tag);
      studio().setDrag({
        x: ev.clientX,
        y: ev.clientY,
        title: side === 'o' ? 'Ease out' : 'Ease in',
        text: Math.round(influence * 100) + '% influence',
        delta: 'how gently the value ' + (side === 'o' ? 'leaves' : 'arrives at') + ' this key',
      });
    };
    followPointer(move, () => studio().setDrag(null));
  };
  /* on the background: a click seeks (and clears the selection unless Shift), a drag box-selects keys */
  const onBackgroundDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const from = toLocal(e),
      add = e.shiftKey;
    startBoxSelect({
      from,
      toLocal,
      setBox,
      onClick: () => {
        if (!add) selectKeys([], null);
        seek(clamp(barT(toBar(from[0])), 0, DUR - 0.01));
      },
      onSelect: selected => selectKeys(keysInBox(keys, selected, toX, toY), path, add),
    });
  };
  if (!spec || !spec.anim)
    return (
      <div className="lane" style={{ height: 30 }}>
        <LaneHead title="Graph" tone="graph" meta="this setting can’t be animated" open onToggle={onCollapse} />
      </div>
    );
  return (
    <div
      className="lane graph"
      ref={laneRef}
      style={{ height: LANE.graph }}
      onPointerDown={onBackgroundDown}
      onDoubleClick={e => {
        const [x, y] = toLocal(e);
        addKeyAt(path, barT(toBar(x)), valueAt(y));
      }}
    >
      <LaneHead
        title={paramLabel({ emitters }, path)}
        tone="graph"
        meta={`${formatValue(lo, spec)} – ${formatValue(hi, spec)}`}
        hint="Graph · double-click to add a key, drag to move, Shift locks the axis, Alt skips snapping · click the name to fold the lane"
        open
        onToggle={onCollapse}
      >
        <div className="lh-tools" onClick={e => e.stopPropagation()}>
          <TrackNav path={path} keys={keys ?? null} />
        </div>
      </LaneHead>
      <canvas className="curve" ref={canvasRef} />
      {keys.map((k, i) => {
        const on = selectedKeyIds.includes(k.id);
        return (
          <Fragment key={k.id}>
            <div
              className={
                'key' + (on ? ' on' : '') + (k.interp === 'hold' ? ' hold' : k.interp === 'linear' ? ' lin' : '')
              }
              style={{ left: toX(k.t), top: toY(k.v) }}
              title={`bar ${fmtBar(k.t)} · ${formatValue(k.v, spec)} · ${k.interp === 'ease' ? `ease ${Math.round(k.i * 100)}/${Math.round(k.o * 100)}%` : k.interp}`}
              onPointerDown={e => onKeyDown(e, k)}
              onDoubleClick={e => {
                e.stopPropagation();
                seek(barT(k.t));
              }}
              onContextMenu={e => {
                e.preventDefault();
                e.stopPropagation();
                const ids = on ? selectedKeyIds : [k.id];
                selectKeys(ids, path);
                openKeyMenu(e.clientX, e.clientY, ids, k.id);
              }}
            />
            {on && i < keys.length - 1 && k.interp === 'ease' && (
              <div
                className="hnd"
                style={{ left: handleX(toX, k, 'o', keys[i + 1]), top: toY(k.v) }}
                title={`Ease out ${Math.round(k.o * 100)}% — drag`}
                onPointerDown={e => onHandleDown(e, k, 'o', keys[i + 1])}
              />
            )}
            {on && i > 0 && keys[i - 1].interp === 'ease' && (
              <div
                className="hnd"
                style={{ left: handleX(toX, k, 'i', keys[i - 1]), top: toY(k.v) }}
                title={`Ease in ${Math.round(k.i * 100)}% — drag`}
                onPointerDown={e => onHandleDown(e, k, 'i', keys[i - 1])}
              />
            )}
          </Fragment>
        );
      })}
      {box && <SelectionBox box={box} />}
    </div>
  );
}
