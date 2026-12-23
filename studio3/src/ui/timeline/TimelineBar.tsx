import { useStudio, useProject, studio, playState } from '../../store.ts';
import { Segmented } from '../controls/Segmented.tsx';
import { Popup } from '../controls/Popup.tsx';
import { AddEmitter } from './AddEmitter.tsx';
import { KeyBar, PasteButton } from './KeyBar.tsx';
import { paramLabel } from './labels.ts';
import { toggleSnap } from '../../app/shortcuts.ts';
import { MAX_PX_PER_BAR } from '../../constants.ts';

export function TimelineBar({
  selectedKeyIds,
  graphPath,
  animatedPaths,
  pxPerBar,
  fitPxPerBar,
}: {
  selectedKeyIds: string[];
  graphPath: string;
  animatedPaths: string[];
  pxPerBar: number;
  fitPxPerBar: number;
}) {
  const snapMode = useStudio(s => s.view.snap);
  const snapGrid = useStudio(s => s.view.snapGrid ?? 'beat');
  const blade = useStudio(s => !!s.view.blade);
  const setView = useStudio(s => s.setView);
  const setFocusParam = useStudio(s => s.setFocusParam);
  const drag = useStudio(s => s.drag);
  const anim = useProject(p => p.anim);
  const emitters = useProject(p => p.emitters);
  const zoomRange = MAX_PX_PER_BAR / fitPxPerBar;
  return (
    <div className="tl-bar">
      <button
        className={'tb magnet' + (snapMode !== 'off' ? ' on' : '')}
        title={
          snapMode !== 'off'
            ? `Snapping to the ${snapMode} · click to drag freely (N)`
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
      <span className="tl-div" />
      <button className="tb" title="Split the clip at the playhead (B)" onClick={() => studio().splitAt(playState().t)}>
        Split
      </button>
      <button
        className={'tb' + (blade ? ' on' : '')}
        title="Cut tool (C): click a clip to split it there · Esc leaves the tool · Alt-click cuts without it"
        onClick={() => setView({ blade: !blade })}
      >
        ✂ Cut
      </button>
      <span className="tl-div" />
      <AddEmitter />
      {selectedKeyIds.length > 0 ? <KeyBar selectedKeyIds={selectedKeyIds} /> : <PasteButton />}
      {drag && (
        <div className="dragread">
          <b>{drag.title}</b>
          <span>{drag.text}</span>
          <em>{drag.delta}</em>
        </div>
      )}
      <span className="spacer" />
      <span className="dim">Graph</span>
      <div style={{ width: 220 }}>
        <Popup
          value={graphPath}
          options={Object.fromEntries(
            [...new Set([graphPath, ...animatedPaths])].map(path => [
              path,
              paramLabel({ emitters }, path) + (anim[path] ? ` · ${anim[path].length} keys` : ''),
            ]),
          )}
          onChange={path => {
            setFocusParam(path);
            setView({ graphOpen: true });
          }}
        />
      </div>
      <span className="tl-div" />
      <button className="tb" title="Show the whole song (Shift+Z)" onClick={() => setView({ pxPerBar: 0 })}>
        Fit
      </button>
      <label className="zoom" title="Zoom the timeline (Ctrl + wheel)">
        <svg viewBox="0 0 12 12" aria-hidden>
          <path d="M2.5 6h7" />
        </svg>
        <input
          type="range"
          min="0"
          max="1"
          step=".01"
          value={Math.log(pxPerBar / fitPxPerBar) / Math.log(zoomRange)}
          onChange={e => setView({ pxPerBar: fitPxPerBar * Math.pow(zoomRange, +e.target.value) })}
        />
        <svg viewBox="0 0 12 12" aria-hidden>
          <path d="M2.5 6h7M6 2.5v7" />
        </svg>
      </label>
    </div>
  );
}
