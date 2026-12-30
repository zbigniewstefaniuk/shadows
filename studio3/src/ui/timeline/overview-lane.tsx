import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { currentProject, playState, readoutTime, studio, usePlay, useProject, useStudio } from '../../store.ts';
import { seek } from '../../runtime.ts';
import { DUR, barT, clamp, fmtBar, tBar } from '../../model/song.ts';
import { evalKeys } from '../../model/ease.ts';
import { paramSpec } from '../../model/project.ts';
import type { Interp, Key } from '../../model/types.ts';
import { KeyframeNav } from '../controls/keyframe-nav.tsx';
import { MenuButton } from '../controls/menu-button.tsx';
import { emptyTrackMenu } from './key-menu.ts';
import { startBoxSelect } from './box-select.ts';
import { SelectionBox } from './selection-box.tsx';
import { lanePoint } from './pointer.ts';
import { formatValue, paramLabel } from './labels.ts';
import { NO_KEYS, atBar, barsWide, type Box, type ClientPoint } from './layout.ts';
import { LaneHead } from './lane-head.tsx';
import { StretchBar } from './stretch-bar.tsx';
import { useKeyActions } from './use-key-actions.ts';
import { useTimeline } from './timeline-context.ts';
import { selectedKeyIds, useAnimatedPaths, useGraphPath, useSelectedKeyIds } from './use-timeline-state.ts';
import { LANE_HEIGHT, OVERVIEW_TOP } from '../../constants.ts';

const ROW = LANE_HEIGHT.ovRow;
const KEY_SHAPES: Record<Interp, string> = { hold: 'hold', linear: 'lin', ease: 'ease' };
const swallow = (e: { stopPropagation: () => void }) => e.stopPropagation();

export function OverviewLane() {
  const { axisRef, openMenu } = useTimeline();
  const paths = useAnimatedPaths();
  const laneRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  if (!paths.length)
    return (
      <div className="lane" style={{ height: 30 }}>
        <LaneHead title="Keyframes" tone="anim" meta="nothing animated" />
        <div className="lane-empty">Click ◇ next to any setting in the Inspector to animate it</div>
      </div>
    );
  const toLocal = (e: ClientPoint) => lanePoint(laneRef.current, e, 'keyframe lane');
  const selectIn = (selected: Box, add: boolean) => {
    const { toBar } = axisRef.current;
    const firstBar = toBar(Math.min(selected.x0, selected.x1));
    const lastBar = toBar(Math.max(selected.x0, selected.x1));
    const top = Math.min(selected.y0, selected.y1);
    const bottom = Math.max(selected.y0, selected.y1);
    const { anim } = currentProject();
    const ids: string[] = [];
    let lastPath: string | null = null;
    paths.forEach((path, row) => {
      const middle = OVERVIEW_TOP + row * ROW + ROW / 2;
      if (middle < top || middle > bottom) return;
      for (const key of anim[path])
        if (key.t >= firstBar && key.t <= lastBar) {
          ids.push(key.id);
          lastPath = path;
        }
    });
    studio().selectKeys(add ? [...new Set([...selectedKeyIds(), ...ids])] : ids, lastPath);
  };
  const onBackgroundDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const from = toLocal(e);
    const add = e.shiftKey;
    startBoxSelect({
      from,
      toLocal,
      setBox,
      onClick: () => {
        if (!add) studio().selectKeys([], null);
        seek(clamp(barT(axisRef.current.toBar(from[0])), 0, DUR - 0.01));
      },
      onSelect: selected => selectIn(selected, add),
    });
  };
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
        openMenu(e.clientX, e.clientY, emptyTrackMenu(axisRef.current.toBar(x), path));
      }}
    >
      <LaneHead
        title={`Keyframes · ${paths.length}`}
        tone="anim"
        hint="One track per animated setting · drag on the background to select keys, Shift adds · drag the bar over a selection to stretch it"
      />
      <StretchBar />
      {paths.map((path, row) => (
        <KeyTrack key={path} path={path} row={row} />
      ))}
      {box && <SelectionBox box={box} />}
    </div>
  );
}

function KeyTrack({ path, row }: { path: string; row: number }) {
  const keys = useProject(p => p.anim[path] ?? NO_KEYS);
  const label = useProject(p => paramLabel(p, path));
  const isGraphed = useGraphPath() === path;
  const selected = new Set(useSelectedKeyIds());
  return (
    <div className={'ovrow' + (isGraphed ? ' on' : '')} style={{ top: OVERVIEW_TOP + row * ROW, height: ROW }}>
      <TrackHead path={path} label={label} keys={keys} />
      {keys.slice(1).map((key, index) => (
        <KeySpan key={key.id} from={keys[index]} to={key} />
      ))}
      {keys.map(key => (
        <KeyMark
          key={key.id}
          path={path}
          label={label}
          keyframe={key}
          state={selected.has(key.id) ? 'selected' : 'idle'}
        />
      ))}
    </div>
  );
}

function KeySpan({ from, to }: { from: Key; to: Key }) {
  if (Math.abs(to.v - from.v) <= 1e-9) return null;
  return (
    <div
      className={'ovspan' + (from.interp === 'hold' ? ' hold' : '')}
      style={{ left: atBar(from.t), width: barsWide(to.t - from.t) }}
    />
  );
}

interface KeyMarkProps {
  path: string;
  label: string;
  keyframe: Key;
  state: 'selected' | 'idle';
}

function KeyMark({ path, label, keyframe, state }: KeyMarkProps) {
  const { press, openKeyMenu } = useKeyActions(path);
  const { id, t, v, interp } = keyframe;
  return (
    <div
      className={`ovkey ${KEY_SHAPES[interp]}` + (state === 'selected' ? ' on' : '')}
      style={{ left: atBar(t) }}
      title={`${label} · bar ${fmtBar(t)} · ${formatValue(v, paramSpec(path))} · ${interp}`}
      onPointerDown={e => press(e, id)}
      onDoubleClick={() => seek(barT(t))}
      onContextMenu={e => openKeyMenu(e, id)}
    />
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
        <TrackValue path={path} keys={keys} />
        <KeyframeNav path={path} keys={keys} now={() => playState().t} />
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

function TrackValue({ path, keys }: { path: string; keys: Key[] }) {
  const value = usePlay(play => formatValue(evalKeys(keys, tBar(readoutTime(play))), paramSpec(path)));
  return <span className="trk-val">{value}</span>;
}
