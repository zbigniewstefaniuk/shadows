/* the timeline's toolbar: snapping, split / cut tool, add emitter, selected keys, drag readout, graph parameter and zoom */
import { useStudio, useProject, studio, playState } from '../../store.ts';
import { Segmented } from '../controls/Segmented.tsx';
import { Popup } from '../controls/Popup.tsx';
import { AddEmitter } from './AddEmitter.tsx';
import { KeyBar } from './KeyBar.tsx';
import { paramLabel } from './labels.ts';
import { MAX_PX_PER_BAR } from './layout.ts';
import { toggleSnap } from '../../app/shortcuts.ts';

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
  const view = useStudio(s => s.view),
    setView = useStudio(s => s.setView),
    setFocusParam = useStudio(s => s.setFocusParam),
    drag = useStudio(s => s.drag),
    anim = useProject(p => p.anim),
    emitters = useProject(p => p.emitters);
  /* the zoom slider is logarithmic: 0 fits the song, 1 is the closest zoom */
  const zoomRange = MAX_PX_PER_BAR / fitPxPerBar;
  return (
    <div className="tl-bar">
      <button
        className={'tb magnet' + (view.snap !== 'off' ? ' on' : '')}
        title={
          view.snap !== 'off'
            ? `Snapping to the ${view.snap} · click to drag freely (N)`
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
        value={view.snap === 'off' ? (view.snapGrid ?? 'beat') : view.snap}
        options={{ beat: 'Beat', bar: 'Bar' }}
        onChange={v => setView(view.snap === 'off' ? { snapGrid: v } : { snap: v })}
      />
      <span className="tl-div" />
      <button className="tb" title="Split the clip at the playhead (B)" onClick={() => studio().splitAt(playState().t)}>
        Split
      </button>
      <button
        className={'tb' + (view.blade ? ' on' : '')}
        title="Cut tool (C): click a clip to split it there · Esc leaves the tool · Alt-click cuts without it"
        onClick={() => setView({ blade: !view.blade })}
      >
        ✂ Cut
      </button>
      <span className="tl-div" />
      <AddEmitter />
      {selectedKeyIds.length > 0 && <KeyBar selectedKeyIds={selectedKeyIds} />}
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
      <input
        type="range"
        min="0"
        max="1"
        step=".01"
        value={Math.log(pxPerBar / fitPxPerBar) / Math.log(zoomRange)}
        onChange={e => setView({ pxPerBar: fitPxPerBar * Math.pow(zoomRange, +e.target.value) })}
        style={{ width: 110, accentColor: 'var(--blue)' }}
      />
    </div>
  );
}
