/* ---------- the keyframe tracks (a dope sheet): one track per animated setting ----------
   Each track has a header in the pinned column (name, live value, previous / add-remove / next key, a ⋯ menu)
   and its keys drawn by interpolation: ◆ linear, ⧗ ease, ■ hold, with a faint bar wherever the value changes.
   Drag on the background to box-select keys across tracks (Shift adds); a click there seeks.
   With two or more keys selected, a stretch bar spans them: drag its ends to time-stretch the selection
   around the other end, drag its middle to move them all. */
import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useStudio, usePlay, playState, studio } from '../../store.ts';
import { seek } from '../../runtime.ts';
import { BAR_END, BAR_START, DUR, barT, clamp, fmtBar, snapBar, tBar } from '../../model/song.ts';
import { paramSpec } from '../../model/project.ts';
import type { Anim, Emitter, Key } from '../../model/types.ts';
import { KeyframeNav } from '../controls/KeyframeNav.tsx';
import { MenuButton } from '../controls/MenuButton.tsx';
import { addsToSelection, keysForClick, startKeyDrag } from './keyDrag.ts';
import { startBoxSelect } from './boxSelect.ts';
import { SelectionBox } from './SelectionBox.tsx';
import { captureDrag, lanePoint } from './pointer.ts';
import { formatValue, paramLabel } from './labels.ts';
import { LANE, type Box, type NumFn, type OpenKeyMenu } from './layout.ts';
import { LaneHead } from './LaneHead.tsx';

/** the tracks start under the lane's one-line header; the stretch bar lives in that header strip */
const OV_TOP = 26;
const swallow = (e: { stopPropagation: () => void }) => e.stopPropagation();
/** the key's drawn shape: its interpolation */
const shapeOf = (k: Key) => (k.interp === 'hold' ? 'hold' : k.interp === 'linear' ? 'lin' : 'ease');

export function OverviewLane({
  anim,
  emitters,
  paths,
  toX,
  toBar,
  width,
  selectedKeyIds,
  graphPath,
  openKeyMenu,
}: {
  anim: Anim;
  emitters: Emitter[];
  paths: string[];
  toX: NumFn;
  toBar: NumFn;
  width: number;
  selectedKeyIds: string[];
  /** the parameter shown in the graph lane (its track is highlighted) */
  graphPath: string;
  openKeyMenu: OpenKeyMenu;
}) {
  const selectKeys = useStudio(s => s.selectKeys),
    ROW = LANE.ovRow;
  const laneRef = useRef<HTMLDivElement>(null),
    [box, setBox] = useState<Box | null>(null);
  if (!paths.length)
    return (
      <div className="lane" style={{ height: 30 }}>
        <LaneHead title="Keyframes" tone="anim" meta="nothing animated" />
        <div className="lane-empty">Click ◇ next to any setting in the Inspector to animate it</div>
      </div>
    );
  const toLocal = (e: { clientX: number; clientY: number }) => lanePoint(laneRef.current, e, 'keyframe lane');
  /* the background: a click seeks (and clears the selection unless Shift), a drag box-selects across tracks */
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
      onSelect: b => {
        const ax = Math.min(b.x0, b.x1),
          bx = Math.max(b.x0, b.x1),
          ay = Math.min(b.y0, b.y1),
          by = Math.max(b.y0, b.y1);
        const ids: string[] = [];
        let lastPath: string | null = null;
        paths.forEach((path, row) => {
          const cy = OV_TOP + row * ROW + ROW / 2;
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
  /* the selected keys on these tracks, for the stretch bar */
  const selected = paths.flatMap(path => anim[path].filter(k => selectedKeyIds.includes(k.id)));
  const t0 = Math.min(...selected.map(k => k.t)),
    t1 = Math.max(...selected.map(k => k.t));
  return (
    <div
      className="lane ov"
      ref={laneRef}
      style={{ height: OV_TOP + paths.length * ROW + 6 }}
      onPointerDown={onBackgroundDown}
    >
      <LaneHead
        title={`Keyframes · ${paths.length}`}
        tone="anim"
        hint="One track per animated setting · drag on the background to select keys, Shift adds · drag the bar over a selection to stretch it"
      />
      {selected.length > 1 && t1 - t0 > 1e-3 && <StretchBar keys={selected} t0={t0} t1={t1} toX={toX} />}
      {paths.map((path, row) => {
        const keys = anim[path],
          label = paramLabel({ emitters }, path),
          spec = paramSpec(path);
        return (
          <div
            key={path}
            className={'ovrow' + (path === graphPath ? ' on' : '')}
            style={{ top: OV_TOP + row * ROW, height: ROW, width }}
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
                  const ids = keysForClick(selectedKeyIds, k.id, addsToSelection(e));
                  selectKeys(ids, path);
                  startKeyDrag(e, ids, null, toX, 0);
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

/* a track's header: name (click: show its graph), live value, ◀ ◆ ▶ and a ⋯ menu */
function TrackHead({ path, label, keys }: { path: string; label: string; keys: Key[] }) {
  const setFocusParam = useStudio(s => s.setFocusParam),
    setView = useStudio(s => s.setView),
    selectKeys = useStudio(s => s.selectKeys),
    clearKeys = useStudio(s => s.clearKeys);
  const showGraph = () => {
    setFocusParam(path);
    setView({ graphOpen: true });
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
              description: 'Ctrl+A in its graph',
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

/* the setting's value at the playhead (updates 8× a second while playing) */
function TrackValue({ path }: { path: string }) {
  const t = usePlay(s => (s.playing ? Math.floor(s.t * 8) / 8 : s.t)),
    value = useStudio(s => s.valueAt(path, t));
  return <span className="trk-val">{formatValue(Number(value), paramSpec(path))}</span>;
}

/** ◀ ◆ ▶ for one animated setting at the playhead (tracks and the graph lane's header) */
export function TrackNav({ path, keys }: { path: string; keys: Key[] | null }) {
  const bar = usePlay(s => tBar(s.playing ? Math.floor(s.t * 4) / 4 : s.t));
  return <KeyframeNav path={path} keys={keys && keys.length ? keys : null} bar={bar} now={() => playState().t} />;
}

/* the bar over a multi-key selection: ends time-stretch it around the other end, the middle moves it */
function StretchBar({ keys, t0, t1, toX }: { keys: Key[]; t0: number; t1: number; toX: NumFn }) {
  const ids = keys.map(k => k.id);
  const stretch = (side: 'l' | 'r') =>
    captureDrag(
      () => keys.map(k => ({ id: k.id, t: k.t, v: k.v })),
      (dx, base, ev) => {
        const pxPerBar = toX(1) - toX(0),
          anchor = side === 'r' ? t0 : t1,
          grabbed = side === 'r' ? t1 : t0,
          raw = grabbed + dx / pxPerBar,
          edge = clamp(ev.altKey ? raw : snapBar(raw, studio().view.snap), BAR_START, BAR_END),
          factor = (edge - anchor) / (grabbed - anchor);
        if (!(factor > 0.02)) return;
        studio().stretchKeys(base, anchor, factor, 'stretch' + ids[0]);
        studio().setDrag({
          x: ev.clientX,
          y: ev.clientY,
          title: `Stretch ${keys.length} keys`,
          text: `× ${factor.toFixed(2)} · ${(Math.abs(edge - anchor) * 4).toFixed(2)} beats long`,
          delta: `${factor >= 1 ? 'slower' : 'faster'} · anchored at bar ${fmtBar(anchor)} (Alt: no snapping)`,
        });
      },
      () => studio().setDrag(null),
    );
  return (
    <div
      className="stretch"
      style={{ left: toX(t0), width: toX(t1) - toX(t0) }}
      title="Drag to move the selected keys · drag an end to stretch them in time"
      onPointerDown={e => {
        if (e.button !== 0) return;
        e.stopPropagation();
        startKeyDrag(e, ids, null, toX, 0);
      }}
    >
      <div className="stretch-h l" title="Stretch from the right end" onPointerDown={stretch('l')} />
      <span className="stretch-label">
        {keys.length} keys · {Number(((t1 - t0) * 4).toFixed(2))} beats
      </span>
      <div className="stretch-h r" title="Stretch from the left end" onPointerDown={stretch('r')} />
    </div>
  );
}
