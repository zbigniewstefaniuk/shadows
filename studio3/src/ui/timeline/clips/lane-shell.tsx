import { useRef, type DragEvent, type ReactNode } from 'react';
import { SUBJECT_DRAG_TYPE } from '../../../constants.ts';
import { studio, useStudio } from '../../../store.ts';
import { replaceSubject } from '../../media/picture-target.ts';
import type { ClientPoint } from '../layout.ts';
import { createSnapper } from '../snapping.ts';
import { useTimeline } from '../timeline-context.ts';
import type { PictureDrop } from './clip-drop.ts';
import { ClipsLaneContext } from './clips-lane-context.ts';
import { GestureMarker } from './gesture-marker.tsx';
import { IDLE, setLaneGesture } from './lane-gesture.ts';

function placePicture(subject: string, drop: PictureDrop) {
  if (drop.kind === 'insert') studio().insertPicture(subject, drop.spot);
  if (drop.kind === 'layer') studio().addOnLayer(subject, drop.layerId, { start: drop.from, end: drop.to });
  if (drop.kind === 'replace') {
    replaceSubject({ clipId: drop.id, subject });
    studio().select('clip', drop.id);
  }
}

interface LaneShellProps {
  lane: string;
  look: string;
  height: number;
  clipIds: readonly string[];
  dropAt: (bar: number, snappedBar: number) => PictureDrop;
  children: ReactNode;
}

export function LaneShell({ lane, look, height, clipIds, dropAt, children }: LaneShellProps) {
  const tool = useStudio(s => s.view.tool);
  const { axisRef } = useTimeline();
  const laneRef = useRef<HTMLDivElement>(null);
  const barAt = (point: ClientPoint) => {
    const box = laneRef.current?.getBoundingClientRect();
    return box ? axisRef.current.toBar(point.clientX - box.left) : 0;
  };
  const cutBarAt = (point: ClientPoint) => createSnapper(clipIds, axisRef.current.pxPerBar)(barAt(point)).bar;
  const dropUnder = (event: DragEvent) =>
    dropAt(barAt(event), createSnapper([], axisRef.current.pxPerBar)(barAt(event), event).bar);
  const showDrop = (event: DragEvent) => {
    if (!event.dataTransfer.types.includes(SUBJECT_DRAG_TYPE)) return;
    event.preventDefault();
    setLaneGesture({ kind: 'dropping', lane, drop: dropUnder(event) });
  };
  return (
    <ClipsLaneContext value={{ barAt, cutBarAt }}>
      <div
        ref={laneRef}
        data-lane={lane}
        className={`lane ${look} tool-${tool}`}
        style={{ height }}
        onPointerMove={e => {
          if (e.buttons) return;
          setLaneGesture(tool === 'cut' || e.altKey ? { kind: 'cutting', lane, bar: cutBarAt(e) } : IDLE);
        }}
        onPointerLeave={e => {
          if (!e.buttons) setLaneGesture(IDLE);
        }}
        onDragEnter={showDrop}
        onDragOver={showDrop}
        onDragLeave={() => setLaneGesture(IDLE)}
        onDrop={e => {
          setLaneGesture(IDLE);
          const subject = e.dataTransfer.getData(SUBJECT_DRAG_TYPE);
          if (!subject) return;
          e.preventDefault();
          placePicture(subject, dropUnder(e));
        }}
      >
        {children}
        <GestureMarker lane={lane} />
      </div>
    </ClipsLaneContext>
  );
}
