/* the timeline's toolbar: snapping, split / cut tool, add emitter, selected keys, drag readout, graph parameter and zoom */
import { useStudio, useProject, studio, playState } from '../../store.ts';
import { Segmented } from '../controls/Segmented.tsx';
import { Popup } from '../controls/Popup.tsx';
import { AddEmitter } from './AddEmitter.tsx';
import { KeyBar } from './KeyBar.tsx';
import { paramLabel } from './labels.ts';
import { MAX_PX_PER_BAR } from './layout.ts';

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
      <Segmented
        small
        value={view.snap}
        options={{ beat: 'Snap beat', bar: 'Snap bar', off: 'Free' }}
        onChange={v => setView({ snap: v })}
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
      <span className="dim">Zoom</span>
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
