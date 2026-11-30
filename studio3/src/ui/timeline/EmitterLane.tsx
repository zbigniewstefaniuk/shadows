/* one emitter's lane: a bar to move, edges to trim, and the burst moment for exploding emitters */
import { useStudio, type StudioState } from '../../store.ts';
import type { Emitter, Selection } from '../../model/types.ts';
import { captureDrag } from './pointer.ts';
import { LANE, type NumFn } from './layout.ts';
import { LaneHead } from './LaneHead.tsx';

type DragMode = 'move' | 'l' | 'r' | 'burst';

export function EmitterLane({
  emitter,
  toX,
  snap,
  selection,
  select,
}: {
  emitter: Emitter;
  toX: NumFn;
  snap: NumFn;
  selection: Selection;
  select: StudioState['select'];
}) {
  const setEmitter = useStudio(s => s.setEmitter),
    setView = useStudio(s => s.setView),
    on = selection.kind === 'emitter' && selection.id === emitter.id,
    pxPerBar = toX(1) - toX(0);
  /** a pointer-down handler that drags the whole emitter, its left/right edge or its burst moment (snapped) */
  const startDrag = (mode: DragMode) =>
    captureDrag(
      () => ({ start: emitter.start, end: emitter.end, burstAt: emitter.burstAt }),
      (dx, from) => {
        const bars = dx / pxPerBar,
          id = emitter.id;
        if (mode === 'move') {
          const start = snap(from.start + bars),
            shift = start - from.start;
          setEmitter(id, { start, end: from.end + shift, burstAt: from.burstAt + shift }, 'emv' + id);
        }
        if (mode === 'l') setEmitter(id, { start: Math.min(snap(from.start + bars), from.end - 0.25) }, 'eml' + id);
        if (mode === 'r') setEmitter(id, { end: Math.max(snap(from.end + bars), from.start + 0.25) }, 'emr' + id);
        if (mode === 'burst') setEmitter(id, { burstAt: snap(from.burstAt + bars) }, 'emb' + id);
      },
    );
  return (
    <div className="lane" style={{ height: LANE.em }}>
      <LaneHead
        title={emitter.name}
        tone={'emitter' + (on ? ' on' : '') + (emitter.enabled === false ? ' off' : '')}
        hint={`${emitter.name} · click its bar to edit it in the Inspector`}
      />
      <div
        className={'ebar' + (on ? ' on' : '') + (emitter.enabled === false ? ' off' : '')}
        style={{ left: toX(emitter.start), width: Math.max(14, toX(emitter.end) - toX(emitter.start)), top: 3 }}
        onPointerDown={e => {
          select('emitter', emitter.id);
          setView({ inspector: 'selection' });
          startDrag('move')(e);
        }}
        title={`${emitter.name} · drag to move, edges to trim`}
      >
        {emitter.name}
        {emitter.mode === 'explode' ? ' · burst' : ` · ${Math.round(emitter.rate)}/s`}
        <div
          className="h l"
          onPointerDown={e => {
            select('emitter', emitter.id);
            startDrag('l')(e);
          }}
        />
        <div
          className="h r"
          onPointerDown={e => {
            select('emitter', emitter.id);
            startDrag('r')(e);
          }}
        />
      </div>
      {emitter.mode === 'explode' && (
        <div
          className="burst"
          style={{ left: toX(emitter.burstAt) }}
          onPointerDown={e => {
            select('emitter', emitter.id);
            startDrag('burst')(e);
          }}
          title="Burst moment — drag"
        />
      )}
    </div>
  );
}
