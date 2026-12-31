import { useShallow } from 'zustand/react/shallow';
import { useStudio, useProject, studio, playState } from '../../store.ts';
import { Segmented } from '../controls/segmented.tsx';
import { Popup } from '../controls/popup.tsx';
import { AddEmitter } from './add-emitter.tsx';
import { KeyBar, PasteButton } from './key-bar.tsx';
import { animatedPaths, paramLabel } from './labels.ts';
import { useAxis } from './timeline-context.ts';
import { useGraphPath, useSelectedKeyIds } from './use-timeline-state.ts';
import { allClips } from '../../model/layers.ts';
import { FilmViewSwitch } from '../film-view-switch.tsx';
import { HearingControl } from '../hearing-control.tsx';
import { useSoundsOf } from '../use-clip-sound.ts';
import { splitAtPlayhead, toggleSnap } from '../../app/shortcuts.ts';
import { MAX_PX_PER_BAR } from '../../constants.ts';

export function TimelineBar() {
  return (
    <div className="tl-bar">
      <FilmViewSwitch />
      <span className="tl-div" />
      <SnapControls />
      <span className="tl-div" />
      <CutControls />
      <span className="tl-div" />
      <HearControls />
      <AddEmitter />
      <KeyControls />
      <DragReadout />
      <span className="spacer" />
      <span className="dim">Graph</span>
      <GraphPicker />
      <span className="tl-div" />
      <ZoomControls />
    </div>
  );
}

function SnapControls() {
  const snapMode = useStudio(s => s.view.snap);
  const snapGrid = useStudio(s => s.view.snapGrid ?? 'beat');
  const setView = useStudio(s => s.setView);
  return (
    <>
      <button
        className={'tb magnet' + (snapMode !== 'off' ? ' on' : '')}
        title={
          snapMode !== 'off'
            ? `Snapping to the ${snapMode}, cuts, keys, sections and the playhead · click to drag freely (N) · hold Alt to skip it once`
            : 'Snapping off · click to snap (N)'
        }
        onClick={() => toggleSnap(studio())}
      >
        <svg viewBox="0 0 16 16" aria-hidden>
          <path d="M4 2v6a4 4 0 0 0 8 0V2M4 5h2.5M9.5 5H12M6.5 2v6a1.5 1.5 0 0 0 3 0V2" />
        </svg>
        Snap
      </button>
      <Segmented
        small
        value={snapMode === 'off' ? snapGrid : snapMode}
        options={{ beat: 'Beat', bar: 'Bar' }}
        onChange={v => setView(snapMode === 'off' ? { snapGrid: v } : { snap: v })}
      />
    </>
  );
}

function CutControls() {
  const tool = useStudio(s => s.view.tool);
  const setView = useStudio(s => s.setView);
  return (
    <>
      <button
        className="tb"
        title="Split the clip at the playhead (B)"
        onClick={() => splitAtPlayhead(studio(), playState().t)}
      >
        Split
      </button>
      <button
        className={'tb' + (tool === 'cut' ? ' on' : '')}
        title="Cut tool (C): click a clip to split it there · Esc leaves the tool · Alt-click cuts without it"
        onClick={() => setView({ tool: tool === 'cut' ? 'select' : 'cut' })}
      >
        ✂ Cut
      </button>
    </>
  );
}

function HearControls() {
  const clips = useProject(useShallow(allClips));
  if (!useSoundsOf(clips).size) return null;
  return (
    <>
      <span
        className="dim"
        title="What plays: the song, the video’s own sound, or both to line them up. Renders always use the song."
      >
        Hear
      </span>
      <HearingControl />
      <span className="tl-div" />
    </>
  );
}

function KeyControls() {
  return useSelectedKeyIds().length > 0 ? <KeyBar /> : <PasteButton />;
}

function DragReadout() {
  const drag = useStudio(s => s.drag);
  if (!drag) return null;
  return (
    <div className="dragread">
      <b>{drag.title}</b>
      <span>{drag.text}</span>
      <em>{drag.delta}</em>
    </div>
  );
}

function GraphPicker() {
  const graphPath = useGraphPath();
  const setView = useStudio(s => s.setView);
  const setFocusParam = useStudio(s => s.setFocusParam);
  const options = useProject(
    useShallow(p =>
      Object.fromEntries(
        [...new Set([graphPath, ...animatedPaths(p.anim)])].map(path => [
          path,
          paramLabel(p, path) + (p.anim[path] ? ` · ${p.anim[path].length} keys` : ''),
        ]),
      ),
    ),
  );
  return (
    <div style={{ width: 220 }}>
      <Popup
        value={graphPath}
        options={options}
        onChange={path => {
          setFocusParam(path);
          setView({ graphLane: 'open' });
        }}
      />
    </div>
  );
}

function ZoomControls() {
  const { axis, fitPxPerBar } = useAxis();
  const setView = useStudio(s => s.setView);
  const zoomRange = MAX_PX_PER_BAR / fitPxPerBar;
  return (
    <>
      <button className="tb" title="Show the whole song (Shift+Z)" onClick={() => setView({ pxPerBar: 0 })}>
        Fit
      </button>
      <label className="zoom" title="Zoom the timeline · Ctrl + wheel zooms where the pointer is">
        <svg viewBox="0 0 12 12" aria-hidden>
          <path d="M2.5 6h7" />
        </svg>
        <input
          type="range"
          min="0"
          max="1"
          step=".01"
          value={Math.log(axis.pxPerBar / fitPxPerBar) / Math.log(zoomRange)}
          onChange={e => setView({ pxPerBar: fitPxPerBar * Math.pow(zoomRange, +e.target.value) })}
        />
        <svg viewBox="0 0 12 12" aria-hidden>
          <path d="M2.5 6h7M6 2.5v7" />
        </svg>
      </label>
    </>
  );
}
