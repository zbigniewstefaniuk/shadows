import { Fragment, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useStudio, useProject, studio } from '../../store.ts';
import { seek } from '../../runtime.ts';
import { barT, fmtBar, clamp, DUR } from '../../model/song.ts';
import { paramSpec } from '../../model/project.ts';
import { evalKeys } from '../../model/ease.ts';
import type { Emitter, Key, NumSpec } from '../../model/types.ts';
import { keysInBox, startBoxSelect } from './boxSelect.ts';
import { prepCanvas, strokeCurve } from './canvas.ts';
import { clickKey, startKeyDrag } from './keyDrag.ts';
import { emptyTrackMenu } from './keyMenu.ts';
import { formatValue, paramLabel } from './labels.ts';
import { NO_KEYS, type Box, type ClientPoint, type NumFn, type OpenKeyMenu, type OpenMenu } from './layout.ts';
import { followPointer, lanePoint } from './pointer.ts';
import { SelectionBox } from './SelectionBox.tsx';
import { LaneHead } from './LaneHead.tsx';
import { TrackNav } from './OverviewLane.tsx';
import {
  CURVE_PICK_PX,
  GRAPH_GROW_PAD,
  GRAPH_PLOT_HEIGHT,
  GRAPH_TOP,
  GRAPH_ZOOM_STEP,
  HANDLE_MIN_INFLUENCE,
  LANE_HEIGHT,
} from '../../constants.ts';

type Side = 'in' | 'out';
type Range = readonly [lo: number, hi: number];

interface HandlePoint {
  readonly bar: number;
  readonly value: number;
}

const GHOST_COLORS = ['rgba(77,141,255,.55)', 'rgba(61,220,132,.55)', 'rgba(255,107,107,.55)', 'rgba(167,139,250,.55)'];

const graphY = (range: Range) => (v: number) =>
  GRAPH_TOP + (1 - (v - range[0]) / (range[1] - range[0] || 1)) * GRAPH_PLOT_HEIGHT;

function autoRange(keys: readonly Key[], staticV: number | undefined, spec: NumSpec | null | undefined): Range {
  const vals = keys.length ? keys.map(k => k.v) : [staticV ?? (spec ? spec.def : 0)];
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  const pad = Math.max((hi - lo) * 0.2, spec ? (spec.max - spec.min) * 0.03 : 0.5);
  lo -= pad;
  hi += pad;
  if (spec) {
    lo = Math.max(lo, spec.min - pad * 0.25);
    hi = Math.min(hi, spec.max + pad * 0.25);
  }
  return [lo, hi];
}

function grownRange(range: Range, keys: readonly Key[]): Range {
  if (!keys.length) return range;
  const pad = (range[1] - range[0]) * GRAPH_GROW_PAD;
  const values = keys.map(k => k.v);
  return [Math.min(range[0], Math.min(...values) - pad), Math.max(range[1], Math.max(...values) + pad)];
}

function selectedRange(keys: readonly Key[], selectedIds: readonly string[], spec: NumSpec | null): Range | null {
  const chosen = keys.filter(k => selectedIds.includes(k.id));
  if (!chosen.length) return null;
  return autoRange(chosen, undefined, spec);
}

const isEase = (key: Key) => key.interp === 'ease';

function handlePoint(key: Key, side: Side, neighbour: Key): HandlePoint {
  const span = Math.abs(neighbour.t - key.t);
  if (side === 'out') return { bar: key.t + key.o * span, value: key.v + (key.speedOut ?? 0) * key.o * span };
  return { bar: key.t - key.i * span, value: key.v - (key.speedIn ?? 0) * key.i * span };
}

export function GraphLane({
  keys: keysIn,
  emitters,
  path,
  toX,
  toBar,
  width,
  selectedKeyIds,
  openKeyMenu,
  openMenu,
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
  openMenu: OpenMenu;
  onCollapse: () => void;
}) {
  const spec = paramSpec(path);
  const numSpec = spec && spec.type === 'num' ? spec : null;
  const keys = keysIn || NO_KEYS;
  const anim = useProject(p => p.anim);
  const selectKeys = useStudio(s => s.selectKeys);
  const setFocusParam = useStudio(s => s.setFocusParam);
  const addKeyAt = useStudio(s => s.addKeyAt);
  const setKeyFields = useStudio(s => s.setKeyFields);
  const staticV = useStudio(s => Number(s.valueAt(path, 0)));
  const [frozenRange, setFrozenRange] = useState<Range | null>(null);
  const [viewRange, setViewRange] = useState<Range | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const laneRef = useRef<HTMLDivElement>(null);
  const rangeRef = useRef<Range>([0, 1]);
  const baseRange = viewRange ?? autoRange(keys, staticV, numSpec);
  const range = frozenRange ? grownRange(frozenRange, keys) : baseRange;
  const [lo, hi] = range;
  const toY = graphY(range);
  const valueAt = (y: number) => lo + (1 - (y - GRAPH_TOP) / GRAPH_PLOT_HEIGHT) * (hi - lo);
  const ghostPaths = Object.keys(anim).filter(
    other => other !== path && anim[other].some(k => selectedKeyIds.includes(k.id)),
  );
  const ghostKey = ghostPaths.join('|');

  useEffect(() => {
    rangeRef.current = range;
  });

  useEffect(() => {
    const lane = laneRef.current;
    if (!lane) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.altKey) return;
      event.preventDefault();
      const bounds = lane.getBoundingClientRect();
      const [low, high] = rangeRef.current;
      const pivot = low + (1 - (event.clientY - bounds.top - GRAPH_TOP) / GRAPH_PLOT_HEIGHT) * (high - low);
      const factor = event.deltaY > 0 ? GRAPH_ZOOM_STEP : 1 / GRAPH_ZOOM_STEP;
      setViewRange([pivot - (pivot - low) * factor, pivot + (high - pivot) * factor]);
    };
    lane.addEventListener('wheel', onWheel, { passive: false });
    return () => lane.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    const yOf = graphY([lo, hi]);
    if (!canvasRef.current) return;
    const ctx = prepCanvas(canvasRef.current, width, LANE_HEIGHT.graph);
    ctx.strokeStyle = 'rgba(255,255,255,.06)';
    ctx.lineWidth = 1;
    for (const f of [0, 0.5, 1]) {
      const y = GRAPH_TOP + f * GRAPH_PLOT_HEIGHT;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    ghostKey
      .split('|')
      .filter(Boolean)
      .forEach((ghost, index) => {
        const ghostKeys = anim[ghost];
        const ghostSpec = paramSpec(ghost);
        const ghostY = graphY(
          autoRange(ghostKeys, undefined, ghostSpec && ghostSpec.type === 'num' ? ghostSpec : null),
        );
        ctx.strokeStyle = GHOST_COLORS[index % GHOST_COLORS.length];
        ctx.lineWidth = 1.2;
        strokeCurve(ctx, toX, toBar, b => evalKeys(ghostKeys, b), ghostY);
      });
    if (!keys.length) {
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
    ctx.strokeStyle = 'rgba(77,141,255,.95)';
    ctx.lineWidth = 1;
    keys.forEach((k, i) => {
      if (!selectedKeyIds.includes(k.id)) return;
      const sides: { side: Side; neighbour: Key | undefined; shown: boolean }[] = [
        { side: 'out', neighbour: keys[i + 1], shown: isEase(k) },
        { side: 'in', neighbour: keys[i - 1], shown: !!keys[i - 1] && isEase(keys[i - 1]) },
      ];
      for (const { side, neighbour, shown } of sides) {
        if (!neighbour || !shown) continue;
        const point = handlePoint(k, side, neighbour);
        ctx.beginPath();
        ctx.moveTo(toX(k.t), yOf(k.v));
        ctx.lineTo(toX(point.bar), yOf(point.value));
        ctx.stroke();
      }
    });
  }, [toX, toBar, lo, hi, keys, width, selectedKeyIds, staticV, anim, ghostKey]);

  const toLocal = (e: ClientPoint) => lanePoint(laneRef.current, e, 'graph lane');

  const pickGhost = (x: number, y: number) =>
    ghostPaths.find(ghost => {
      const ghostKeys = anim[ghost];
      const ghostSpec = paramSpec(ghost);
      const ghostY = graphY(autoRange(ghostKeys, undefined, ghostSpec && ghostSpec.type === 'num' ? ghostSpec : null));
      return Math.abs(ghostY(evalKeys(ghostKeys, toBar(x))) - y) < CURVE_PICK_PX;
    });

  const onKeyDown = (e: ReactPointerEvent<HTMLDivElement>, k: Key) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const click = clickKey(selectedKeyIds, k.id, e);
    selectKeys(click.ids, path);
    if (!click.drag) return;
    setFrozenRange(range);
    startKeyDrag({
      event: e,
      ids: click.ids,
      anchorId: k.id,
      valuePath: path,
      toX,
      valuePerPx: (hi - lo) / GRAPH_PLOT_HEIGHT,
      onEnd: () => setFrozenRange(null),
    });
  };

  const onHandleDown = (e: ReactPointerEvent<HTMLDivElement>, k: Key, side: Side, neighbour: Key) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const span = Math.abs(neighbour.t - k.t) || 1;
    const tag = 'handle' + k.id + side;
    const frozen = range;
    setFrozenRange(frozen);
    const valueOf = (y: number) => frozen[0] + (1 - (y - GRAPH_TOP) / GRAPH_PLOT_HEIGHT) * (frozen[1] - frozen[0]);
    const move = (ev: PointerEvent) => {
      const [lx, ly] = toLocal(ev);
      const influence = clamp(Math.abs(toBar(lx) - k.t) / span, HANDLE_MIN_INFLUENCE, 1);
      const reach = influence * span;
      const value = valueOf(ly);
      const speed = side === 'out' ? (value - k.v) / reach : (k.v - value) / reach;
      const breaking = ev.altKey || !!k.broken;
      const influencePatch = side === 'out' ? { o: influence } : { i: influence };
      const speedPatch = ev.shiftKey
        ? {}
        : breaking
          ? side === 'out'
            ? { speedOut: speed, broken: true }
            : { speedIn: speed, broken: true }
          : { speedIn: speed, speedOut: speed };
      setKeyFields(k.id, { ...influencePatch, ...speedPatch }, tag);
      studio().setDrag({
        x: ev.clientX,
        y: ev.clientY,
        title: side === 'out' ? 'Leaving this key' : 'Arriving at this key',
        text: `${Math.round(influence * 100)}% · speed ${formatValue(ev.shiftKey ? (side === 'out' ? (k.speedOut ?? 0) : (k.speedIn ?? 0)) : speed, numSpec)}/bar`,
        delta: breaking ? 'handles split (Alt)' : 'handles linked · Alt splits · Shift keeps the speed',
      });
    };
    followPointer(move, () => {
      studio().setDrag(null);
      setFrozenRange(null);
    });
  };

  const flattenHandle = (k: Key, side: Side) =>
    setKeyFields(
      k.id,
      k.broken ? (side === 'out' ? { speedOut: 0 } : { speedIn: 0 }) : { speedIn: 0, speedOut: 0 },
      null,
    );

  const onBackgroundDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const from = toLocal(e);
    const ghost = pickGhost(from[0], from[1]);
    if (ghost) {
      setFocusParam(ghost);
      return;
    }
    const add = e.shiftKey;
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

  const fitSelected = selectedRange(keys, selectedKeyIds, numSpec);
  return (
    <div
      className="lane graph"
      ref={laneRef}
      style={{ height: LANE_HEIGHT.graph }}
      onPointerDown={onBackgroundDown}
      onDoubleClick={e => {
        const [x, y] = toLocal(e);
        addKeyAt(path, barT(toBar(x)), valueAt(y));
      }}
      onContextMenu={e => {
        e.preventDefault();
        const [x] = toLocal(e);
        openMenu(e.clientX, e.clientY, emptyTrackMenu(toBar(x), path));
      }}
    >
      <LaneHead
        title={paramLabel({ emitters }, path)}
        tone="graph"
        meta={`${formatValue(lo, spec)} – ${formatValue(hi, spec)}`}
        hint="Graph · double-click to add a key · drag keys to move · drag the blue handles to shape the curve (Alt splits them) · Alt+wheel zooms · click the name to fold"
        open
        onToggle={onCollapse}
      >
        <div className="lh-tools" onClick={e => e.stopPropagation()}>
          <TrackNav path={path} keys={keys ?? null} />
          <button className="lh-fit" title="Show every key" disabled={!viewRange} onClick={() => setViewRange(null)}>
            Fit all
          </button>
          <button
            className="lh-fit"
            title="Zoom to the selected keys"
            disabled={!fitSelected}
            onClick={() => setViewRange(fitSelected)}
          >
            Fit selected
          </button>
        </div>
        {ghostPaths.length > 0 && (
          <div className="lh-ghosts">
            {ghostPaths.map((ghost, index) => (
              <button
                key={ghost}
                style={{ color: GHOST_COLORS[index % GHOST_COLORS.length] }}
                onClick={e => {
                  e.stopPropagation();
                  setFocusParam(ghost);
                }}
              >
                {paramLabel({ emitters }, ghost)}
              </button>
            ))}
          </div>
        )}
      </LaneHead>
      <canvas className="curve" ref={canvasRef} />
      {keys.map((k, i) => {
        const on = selectedKeyIds.includes(k.id);
        const previous = keys[i - 1];
        const next = keys[i + 1];
        const handles: { side: Side; neighbour: Key }[] = [
          ...(on && next && isEase(k) ? [{ side: 'out' as const, neighbour: next }] : []),
          ...(on && previous && isEase(previous) ? [{ side: 'in' as const, neighbour: previous }] : []),
        ];
        return (
          <Fragment key={k.id}>
            <div
              className={
                'key' + (on ? ' on' : '') + (k.interp === 'hold' ? ' hold' : k.interp === 'linear' ? ' lin' : ' ease')
              }
              style={{ left: toX(k.t), top: toY(k.v) }}
              title={`bar ${fmtBar(k.t)} · ${formatValue(k.v, spec)} · ${k.interp}`}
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
            {handles.map(({ side, neighbour }) => {
              const point = handlePoint(k, side, neighbour);
              return (
                <div
                  key={side}
                  className={'hnd' + (k.broken ? ' broken' : '')}
                  style={{ left: toX(point.bar), top: toY(point.value) }}
                  title={`${side === 'out' ? 'Leaving' : 'Arriving'}: drag to shape · Alt splits · Shift keeps the speed · double-click flattens`}
                  onPointerDown={e => onHandleDown(e, k, side, neighbour)}
                  onDoubleClick={e => {
                    e.stopPropagation();
                    flattenHandle(k, side);
                  }}
                />
              );
            })}
          </Fragment>
        );
      })}
      {box && <SelectionBox box={box} />}
    </div>
  );
}
