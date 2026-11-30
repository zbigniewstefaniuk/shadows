/* ---------- every animated parameter at a glance; click a row to edit its curve ---------- */
import { useStudio } from '../../store.ts';
import { seek } from '../../runtime.ts';
import { barT, fmtBar } from '../../model/song.ts';
import { paramSpec } from '../../model/project.ts';
import type { Anim, Emitter } from '../../model/types.ts';
import { addsToSelection, keysForClick, startKeyDrag } from './keyDrag.ts';
import { formatValue, paramLabel } from './labels.ts';
import { LANE, type NumFn, type OpenKeyMenu } from './layout.ts';
import { LaneHead } from './LaneHead.tsx';

export function OverviewLane({
  anim,
  emitters,
  paths,
  toX,
  width,
  selectedKeyIds,
  graphPath,
  openKeyMenu,
}: {
  anim: Anim;
  emitters: Emitter[];
  paths: string[];
  toX: NumFn;
  width: number;
  selectedKeyIds: string[];
  /** the parameter shown in the graph lane (its row is highlighted) */
  graphPath: string;
  openKeyMenu: OpenKeyMenu;
}) {
  const selectKeys = useStudio(s => s.selectKeys),
    setFocusParam = useStudio(s => s.setFocusParam),
    setView = useStudio(s => s.setView),
    ROW = LANE.ovRow;
  if (!paths.length)
    return (
      <div className="lane" style={{ height: 24 }}>
        <LaneHead title="Animation" tone="anim" meta="nothing animated" />
        <div className="lane-empty">Click ◇ next to any setting in the Inspector to animate it</div>
      </div>
    );
  return (
    <div className="lane ov" style={{ height: paths.length * ROW + 22 }}>
      <LaneHead title="Animation" tone="anim" meta={`${paths.length} parameters`} />
      {paths.map((path, row) => (
        <div
          key={path}
          className={'ovrow' + (path === graphPath ? ' on' : '')}
          style={{ top: 18 + row * ROW, height: ROW, width }}
          onPointerDown={() => setFocusParam(path)}
        >
          <div className="ovname">
            <span title="Show its graph" onClick={() => setView({ graphOpen: true })}>
              {paramLabel({ emitters }, path)}
            </span>
          </div>
          {anim[path].map(k => (
            <div
              key={k.id}
              className={'ovkey' + (selectedKeyIds.includes(k.id) ? ' on' : '')}
              style={{ left: toX(k.t) }}
              title={`${paramLabel({ emitters }, path)} · bar ${fmtBar(k.t)} · ${formatValue(k.v, paramSpec(path))}`}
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
                const ids = selectedKeyIds.includes(k.id) ? selectedKeyIds : [k.id];
                selectKeys(ids, path);
                openKeyMenu(e.clientX, e.clientY, ids, k.id);
              }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
