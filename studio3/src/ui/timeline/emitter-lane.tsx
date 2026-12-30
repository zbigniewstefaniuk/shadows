import type { PointerEvent } from 'react';
import { studio, useStudio } from '../../store.ts';
import type { Emitter } from '../../model/types.ts';
import { atBar, barsWide } from './layout.ts';
import { captureDrag } from './pointer.ts';
import { LaneHead } from './lane-head.tsx';
import { createSnapper } from './snapping.ts';
import { useTimeline } from './timeline-context.ts';
import { EMITTER_MIN_BARS, LANE_HEIGHT, SAME_BAR } from '../../constants.ts';
import { BAR_END, BAR_START, BEATS_PER_BAR, barT, clamp, fmt, fmtBar } from '../../model/song.ts';
import { RATE_SOURCE_LABELS } from '../../model/emitter-params.ts';

type DragMode = 'move' | 'l' | 'r' | 'burst';
type EmitterSpan = Pick<Emitter, 'start' | 'end' | 'burstAt'>;

function draggedSpan(mode: DragMode, bar: number, from: EmitterSpan, grabbed: number): EmitterSpan {
  switch (mode) {
    case 'move': {
      const shift = clamp(bar - grabbed, BAR_START - from.start, BAR_END - from.end);
      return { start: from.start + shift, end: from.end + shift, burstAt: from.burstAt + shift };
    }
    case 'l':
      return { ...from, start: clamp(bar, BAR_START, from.end - EMITTER_MIN_BARS) };
    case 'r':
      return { ...from, end: clamp(bar, from.start + EMITTER_MIN_BARS, BAR_END) };
    case 'burst':
      return { ...from, burstAt: clamp(bar, from.start, from.end) };
  }
}

export function EmitterLane({ emitter }: { emitter: Emitter }) {
  const { axisRef } = useTimeline();
  const select = useStudio(s => s.select);
  const setEmitter = useStudio(s => s.setEmitter);
  const moveEmitter = useStudio(s => s.moveEmitter);
  const setView = useStudio(s => s.setView);
  const on = useStudio(s => s.selection.kind === 'emitter' && s.selection.id === emitter.id);
  const follows = emitter.rateSource !== 'manual';
  const movedBy = emitter.mode === 'explode' ? 'burstAt' : 'start';
  const startDrag = (mode: DragMode, event: PointerEvent<HTMLElement>) => {
    const grip = ({ move: movedBy, l: 'start', r: 'end', burst: 'burstAt' } as const)[mode];
    const { pxPerBar } = axisRef.current;
    const { start, end, burstAt } = emitter;
    const grabbed = emitter[grip];
    const snap = createSnapper([emitter.id], pxPerBar);
    captureDrag(
      event,
      (dx, ev) => {
        const { bar, target } = snap(grabbed + dx / pxPerBar, ev);
        const dragged = draggedSpan(mode, bar, { start, end, burstAt }, grabbed);
        const beats = (dragged[grip] - grabbed) * BEATS_PER_BAR;
        const tag = `em-${mode}-${emitter.id}`;
        if (mode === 'move') moveEmitter(emitter.id, dragged.start, tag);
        else setEmitter(emitter.id, dragged, tag);
        studio().setDrag({
          x: ev.clientX,
          y: ev.clientY,
          title: emitter.name,
          text: `bar ${fmtBar(dragged[grip])} · ${fmt(barT(dragged[grip]))}`,
          delta: `Δ ${beats >= 0 ? '+' : ''}${beats.toFixed(2)} beats`,
          snappedTo: Math.abs(dragged[grip] - bar) < SAME_BAR ? target : undefined,
        });
      },
      () => studio().setDrag(null),
    );
  };
  return (
    <div className="lane" style={{ height: LANE_HEIGHT.em }}>
      <LaneHead
        title={emitter.name}
        tone={'emitter' + (on ? ' on' : '') + (emitter.enabled ? '' : ' off')}
        hint={`${emitter.name} · click its bar to edit it in the Inspector`}
      />
      <div
        className={'ebar' + (on ? ' on' : '') + (emitter.enabled ? '' : ' off')}
        style={{ left: atBar(emitter.start), width: `max(14px, ${barsWide(emitter.end - emitter.start)})`, top: 3 }}
        onPointerDown={e => {
          select('emitter', emitter.id);
          setView({ inspector: 'selection' });
          startDrag('move', e);
        }}
        title={`${emitter.name} · drag to move, edges to trim`}
      >
        {emitter.name}
        {emitter.mode === 'explode' ? ' · burst' : ` · ${follows ? 'up to ' : ''}${Math.round(emitter.rate)}/s`}
        {follows && ` · ${RATE_SOURCE_LABELS[emitter.rateSource].toLowerCase()}`}
        <div
          className="h l"
          onPointerDown={e => {
            select('emitter', emitter.id);
            startDrag('l', e);
          }}
        />
        <div
          className="h r"
          onPointerDown={e => {
            select('emitter', emitter.id);
            startDrag('r', e);
          }}
        />
      </div>
      {emitter.mode === 'explode' && (
        <div
          className="burst"
          style={{ left: atBar(emitter.burstAt) }}
          onPointerDown={e => {
            select('emitter', emitter.id);
            startDrag('burst', e);
          }}
          title="Burst moment — drag"
        />
      )}
    </div>
  );
}
