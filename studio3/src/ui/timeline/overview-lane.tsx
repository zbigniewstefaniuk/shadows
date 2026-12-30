import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useStudio, usePlay, useProject, playState, studio } from '../../store.ts';
import { seek } from '../../runtime.ts';
import { BAR_END, BAR_START, BEATS_PER_BAR, DUR, barT, clamp, fmtBar, tBar } from '../../model/song.ts';
import { paramSpec } from '../../model/project.ts';
import type { Key } from '../../model/types.ts';
import { KeyframeNav } from '../controls/keyframe-nav.tsx';
import { MenuButton } from '../controls/menu-button.tsx';
import { clickKey, startKeyDrag } from './key-drag.ts';
import { emptyTrackMenu } from './key-menu.ts';
import { startBoxSelect } from './box-select.ts';
import { SelectionBox } from './selection-box.tsx';
import { captureDrag, lanePoint } from './pointer.ts';
import { formatValue, paramLabel } from './labels.ts';
import { type Box } from './layout.ts';
import { LaneHead } from './lane-head.tsx';
import { createSnapper } from './snapping.ts';
import { useTimeline } from './timeline-context.ts';
import { useAnimatedPaths, useGraphPath, useSelectedKeyIds } from './use-timeline-state.ts';
import { LANE_HEIGHT, OVERVIEW_TOP } from '../../constants.ts';

const swallow = (e: { stopPropagation: () => void }) => e.stopPropagation();
const shapeOf = (k: Key) => (k.interp === 'hold' ? 'hold' : k.interp === 'linear' ? 'lin' : 'ease');

export function OverviewLane() {
  const { toX, toBar, width, pxPerBar, openMenu, openKeyMenu } = useTimeline();
  const anim = useProject(p => p.anim);
  const emitters = useProject(p => p.emitters);
  const paths = useAnimatedPaths();
  const graphPath = useGraphPath();
  const selectedKeyIds = useSelectedKeyIds();
  const selectKeys = useStudio(s => s.selectKeys);
  const ROW = LANE_HEIGHT.ovRow;
  const laneRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  if (!paths.length)
    return (
      <div className="lane" style={{ height: 30 }}>
        <LaneHead title="Keyframes" tone="anim" meta="nothing animated" />
        <div className="lane-empty">Click ◇ next to any setting in the Inspector to animate it</div>
      </div>
    );
  const toLocal = (e: { clientX: number; clientY: number }) => lanePoint(laneRef.current, e, 'keyframe lane');
  const onBackgroundDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const from = toLocal(e);
    const add = e.shiftKey;
    startBoxSelect({
      from,
      toLocal,
      setBox,
      onClick: () => {
        if (!add) selectKeys([], null);
        seek(clamp(barT(toBar(from[0])), 0, DUR - 0.01));
      },
      onSelect: b => {
        const ax = Math.min(b.x0, b.x1);
        const bx = Math.max(b.x0, b.x1);
        const ay = Math.min(b.y0, b.y1);
        const by = Math.max(b.y0, b.y1);
        const ids: string[] = [];
        let lastPath: string | null = null;
        paths.forEach((path, row) => {
          const cy = OVERVIEW_TOP + row * ROW + ROW / 2;
          if (cy < ay || cy > by) return;
          for (const k of anim[path])
            if (toX(k.t) >= ax && toX(k.t) <= bx) {
              ids.push(k.id);
              lastPath = path;
            }
        });
        selectKeys(add ? [...new Set([...selectedKeyIds, ...ids])] : ids, lastPath);
      },
    });
  };
  const selected = paths.flatMap(path => anim[path].filter(k => selectedKeyIds.includes(k.id)));
  const t0 = Math.min(...selected.map(k => k.t));
  const t1 = Math.max(...selected.map(k => k.t));
  return (
    <div
      className="lane ov"
      ref={laneRef}
      style={{ height: OVERVIEW_TOP + paths.length * ROW + 6 }}
      onPointerDown={onBackgroundDown}
      onContextMenu={e => {
        e.preventDefault();
        const [x, y] = toLocal(e);
        const row = Math.floor((y - OVERVIEW_TOP) / ROW);
        const path = paths[clamp(row, 0, paths.length - 1)];
        openMenu(e.clientX, e.clientY, emptyTrackMenu(toBar(x), path));
      }}
    >
      <LaneHead
        title={`Keyframes · ${paths.length}`}
        tone="anim"
        hint="One track per animated setting · drag on the background to select keys, Shift adds · drag the bar over a selection to stretch it"
      />
      {selected.length > 1 && t1 - t0 > 1e-3 && <StretchBar keys={selected} t0={t0} t1={t1} />}
      {paths.map((path, row) => {
        const keys = anim[path];
        const label = paramLabel({ emitters }, path);
        const spec = paramSpec(path);
        return (
          <div
            key={path}
            className={'ovrow' + (path === graphPath ? ' on' : '')}
            style={{ top: OVERVIEW_TOP + row * ROW, height: ROW, width }}
          >
            <TrackHead path={path} label={label} keys={keys} />
            {keys.slice(1).map((k, i) => {
              const a = keys[i];
              return Math.abs(k.v - a.v) > 1e-9 ? (
                <div
                  key={'s' + k.id}
                  className={'ovspan' + (a.interp === 'hold' ? ' hold' : '')}
                  style={{ left: toX(a.t), width: toX(k.t) - toX(a.t) }}
                />
              ) : null;
            })}
            {keys.map(k => (
              <div
                key={k.id}
                className={`ovkey ${shapeOf(k)}` + (selectedKeyIds.includes(k.id) ? ' on' : '')}
                style={{ left: toX(k.t) }}
                title={`${label} · bar ${fmtBar(k.t)} · ${formatValue(k.v, spec)} · ${k.interp}`}
                onPointerDown={e => {
                  if (e.button !== 0) return;
                  e.stopPropagation();
                  const click = clickKey(selectedKeyIds, k.id, e);
                  selectKeys(click.ids, path);
                  if (click.drag)
                    startKeyDrag({
                      event: e,
                      ids: click.ids,
                      anchorId: k.id,
                      valuePath: null,
                      pxPerBar,
                      valuePerPx: 0,
                    });
                }}
                onDoubleClick={() => seek(barT(k.t))}
                onContextMenu={e => {
                  e.preventDefault();
                  e.stopPropagation();
                  const ids = selectedKeyIds.includes(k.id) ? selectedKeyIds : [k.id];
                  selectKeys(ids, path);
                  openKeyMenu(e.clientX, e.clientY, ids, k.id);
                }}
              />
            ))}
          </div>
        );
      })}
      {box && <SelectionBox box={box} />}
    </div>
  );
}

function TrackHead({ path, label, keys }: { path: string; label: string; keys: Key[] }) {
  const setFocusParam = useStudio(s => s.setFocusParam);
  const setView = useStudio(s => s.setView);
  const selectKeys = useStudio(s => s.selectKeys);
  const clearKeys = useStudio(s => s.clearKeys);
  const showGraph = () => {
    setFocusParam(path);
    setView({ graphLane: 'open' });
  };
  return (
    <div className="ovname" onPointerDown={swallow} onDoubleClick={swallow} onContextMenu={swallow}>
      <div className="trk">
        <button className="trk-name" title={`${label} · show its graph`} onClick={showGraph}>
          {label}
        </button>
        <TrackValue path={path} />
        <TrackNav path={path} keys={keys} />
        <MenuButton
          className="trk-more"
          label="⋯"
          items={[
            { label: 'Show its graph', onClick: showGraph },
            {
              label: `Select all ${keys.length} keys`,
              onClick: () =>
                selectKeys(
                  keys.map(k => k.id),
                  path,
                ),
            },
            {
              label: 'Remove animation',
              description: 'keeps the value at the playhead',
              onClick: () => clearKeys(path, playState().t),
            },
          ]}
        />
      </div>
    </div>
  );
}

function TrackValue({ path }: { path: string }) {
  const t = usePlay(s => (s.playing ? Math.floor(s.t * 8) / 8 : s.t));
  const value = useStudio(s => s.valueAt(path, t));
  return <span className="trk-val">{formatValue(Number(value), paramSpec(path))}</span>;
}

export function TrackNav({ path, keys }: { path: string; keys: Key[] | null }) {
  const bar = usePlay(s => tBar(s.playing ? Math.floor(s.t * 4) / 4 : s.t));
  return <KeyframeNav path={path} keys={keys && keys.length ? keys : null} bar={bar} now={() => playState().t} />;
}

function StretchBar({ keys, t0, t1 }: { keys: Key[]; t0: number; t1: number }) {
  const { toX, pxPerBar } = useTimeline();
  const ids = keys.map(k => k.id);
  const stretch = (side: 'l' | 'r') =>
    captureDrag(
      () => ({ base: keys.map(k => ({ id: k.id, t: k.t, v: k.v })), snap: createSnapper(ids, pxPerBar) }),
      (dx, { base, snap }, ev) => {
        const anchor = side === 'r' ? t0 : t1;
        const grabbed = side === 'r' ? t1 : t0;
        const { bar, target } = snap(grabbed + dx / pxPerBar, ev);
        const edge = clamp(bar, BAR_START, BAR_END);
        const factor = (edge - anchor) / (grabbed - anchor);
        if (!(factor > 0.02)) return;
        studio().stretchKeys(base, anchor, factor, 'stretch' + ids[0]);
        studio().setDrag({
          x: ev.clientX,
          y: ev.clientY,
          title: `Stretch ${keys.length} keys`,
          text: `× ${factor.toFixed(2)} · ${(Math.abs(edge - anchor) * BEATS_PER_BAR).toFixed(2)} beats long`,
          delta: `${factor >= 1 ? 'slower' : 'faster'} · anchored at bar ${fmtBar(anchor)} (Alt: no snapping)`,
          snappedTo: edge === bar ? target : undefined,
        });
      },
      () => {
        studio().settleKeys(ids, 'stretch' + ids[0]);
        studio().setDrag(null);
      },
    );
  return (
    <div
      className="stretch"
      style={{ left: toX(t0), width: toX(t1) - toX(t0) }}
      title="Drag to move the selected keys · drag an end to stretch them in time"
      onPointerDown={e => {
        if (e.button !== 0) return;
        e.stopPropagation();
        startKeyDrag({ event: e, ids, anchorId: ids[0], valuePath: null, pxPerBar, valuePerPx: 0 });
      }}
    >
      <div className="stretch-h l" title="Stretch from the right end" onPointerDown={stretch('l')} />
      <span className="stretch-label">
        {keys.length} keys · {Number(((t1 - t0) * BEATS_PER_BAR).toFixed(2))} beats
      </span>
      <div className="stretch-h r" title="Stretch from the left end" onPointerDown={stretch('r')} />
    </div>
  );
}
