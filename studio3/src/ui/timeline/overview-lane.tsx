import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { currentProject, playState, readoutTime, studio, usePlay, useProject, useStudio } from '../../store.ts';
import { seek } from '../../runtime.ts';
import { DUR, barT, clamp, fmtBar, tBar } from '../../model/song.ts';
import { clipShownAt } from '../../model/layers.ts';
import { motionPath, pathOnClip } from '../../model/own-settings.ts';
import { scopeOf } from '../../model/param-path.ts';
import { sceneParamOf } from '../../model/scene-settings.ts';
import { keySecond } from '../../store/key-time.ts';
import { settingAt } from '../../store/setting-values.ts';
import { paramSpec } from '../../model/project.ts';
import type { Interp, Key, Project } from '../../model/types.ts';
import { KeyframeNav } from '../controls/keyframe-nav.tsx';
import { MenuButton } from '../controls/menu-button.tsx';
import { emptyTrackMenu } from './key-menu.ts';
import { startBoxSelect } from './box-select.ts';
import { SelectionBox } from './selection-box.tsx';
import { lanePoint } from './pointer.ts';
import { formatValue, paramLabel, pathsOfRow } from './labels.ts';
import { NO_KEYS, atBar, barsWide, type Box, type ClientPoint } from './layout.ts';
import { LaneHead } from './lane-head.tsx';
import { showGraph } from './show-graph.ts';
import { StretchBar } from './stretch-bar.tsx';
import { useKeyActions } from './use-key-actions.ts';
import { useTimeline } from './timeline-context.ts';
import { selectedKeyIds, useGraphPath, useKeyRows, useSelectedKeyIds } from './use-timeline-state.ts';
import { LANE_HEIGHT, OVERVIEW_TOP } from '../../constants.ts';

const ROW = LANE_HEIGHT.ovRow;
const NOT_HERE = '–';
const KEY_SHAPES: Record<Interp, string> = { hold: 'hold', linear: 'lin', ease: 'ease' };
const swallow = (e: { stopPropagation: () => void }) => e.stopPropagation();

export function OverviewLane() {
  const { axisRef, openMenu } = useTimeline();
  const rows = useKeyRows();
  const laneRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  if (!rows.length)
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
    rows.forEach((row, place) => {
      const middle = OVERVIEW_TOP + place * ROW + ROW / 2;
      if (middle < top || middle > bottom) return;
      for (const path of pathsOfRow(anim, row))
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
      style={{ height: OVERVIEW_TOP + rows.length * ROW + 6 }}
      onPointerDown={onBackgroundDown}
      onContextMenu={e => {
        e.preventDefault();
        const [x, y] = toLocal(e);
        const place = Math.floor((y - OVERVIEW_TOP) / ROW);
        const bar = axisRef.current.toBar(x);
        const project = currentProject();
        const row = rows[clamp(place, 0, rows.length - 1)];
        openMenu(e.clientX, e.clientY, emptyTrackMenu(bar, trackPathAt(project, row, bar)));
      }}
    >
      <LaneHead
        title={`Keyframes · ${rows.length}`}
        tone="anim"
        hint="One track per animated setting · drag on the background to select keys, Shift adds · drag the bar over a selection to stretch it"
      />
      <StretchBar />
      {rows.map((row, place) => (
        <KeyRow key={row} row={row} place={place} />
      ))}
      {box && <SelectionBox box={box} />}
    </div>
  );
}

const trackPathAt = (project: Project, row: string, bar: number) =>
  sceneParamOf(row)
    ? pathOnClip(project, clipShownAt(project, bar), row)
    : scopeOf(row).kind === 'project'
      ? motionPath(project, clipShownAt(project, bar), row)
      : row;

function KeyRow({ row, place }: { row: string; place: number }) {
  const project = useProject(p => p);
  const paths = pathsOfRow(project.anim, row);
  const headPath = usePlay(({ t }) => trackPathAt(project, row, tBar(t)));
  const isGraphed = paths.includes(useGraphPath());
  return (
    <div className={'ovrow' + (isGraphed ? ' on' : '')} style={{ top: OVERVIEW_TOP + place * ROW, height: ROW }}>
      <TrackHead path={headPath} label={paramLabel(project, row)} rowPaths={paths} />
      {paths.map(path => (
        <KeyTrack key={path} path={path} />
      ))}
    </div>
  );
}

function KeyTrack({ path }: { path: string }) {
  const keys = useProject(p => p.anim[path] ?? NO_KEYS);
  const label = useProject(p => paramLabel(p, path));
  const selected = new Set(useSelectedKeyIds());
  return (
    <>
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
    </>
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
      onDoubleClick={() => seek(keySecond(currentProject(), path, t))}
      onContextMenu={e => openKeyMenu(e, id)}
    />
  );
}

interface TrackHeadProps {
  path: string;
  label: string;
  rowPaths: string[];
}

function TrackHead({ path, label, rowPaths }: TrackHeadProps) {
  const keys = useProject(p => p.anim[path] ?? null);
  const anim = useProject(p => p.anim);
  const ids = rowPaths.flatMap(each => anim[each].map(({ id }) => id));
  const owner =
    scopeOf(path).kind === 'clip'
      ? 'this clip'
      : scopeOf(path).kind === 'emitter'
        ? 'the emitter'
        : 'the whole project';
  const selectKeys = useStudio(s => s.selectKeys);
  const clearKeys = useStudio(s => s.clearKeys);
  return (
    <div className="ovname" onPointerDown={swallow} onDoubleClick={swallow} onContextMenu={swallow}>
      <div className="trk">
        <button className="trk-name" title={`${label} · show its graph`} onClick={() => showGraph(path)}>
          {label}
        </button>
        <TrackValue path={path} />
        <KeyframeNav path={path} keys={keys} now={() => playState().t} />
        <MenuButton
          className="trk-more"
          label="⋯"
          items={[
            { label: 'Show its graph', onClick: () => showGraph(path) },
            {
              label: `Select all ${ids.length} keys`,
              onClick: () => selectKeys(ids, path),
            },
            ...(keys
              ? [
                  {
                    label: `Remove animation from ${owner}`,
                    description: 'keeps the value at the playhead',
                    onClick: () => clearKeys(path, playState().t),
                  },
                ]
              : []),
          ]}
        />
      </div>
    </div>
  );
}

function TrackValue({ path }: { path: string }) {
  const project = useProject(p => p);
  const spec = paramSpec(path);
  const value = usePlay(play =>
    spec?.anim ? formatValue(Number(settingAt(project, path, tBar(readoutTime(play)))), spec) : NOT_HERE,
  );
  return <span className="trk-val">{value}</span>;
}
