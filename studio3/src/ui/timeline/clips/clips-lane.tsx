import { useRef, useState, type DragEvent } from 'react';
import { LANE_HEIGHT, SUBJECT_DRAG_TYPE } from '../../../constants.ts';
import { studio, useProject, useStudio } from '../../../store.ts';
import type { ClientPoint } from '../layout.ts';
import { LaneHead } from '../lane-head.tsx';
import { createSnapper } from '../snapping.ts';
import { useTimeline } from '../timeline-context.ts';
import { ClipBlock } from './clip-block.tsx';
import { pictureDropAt, type PictureDrop } from './clip-drop.ts';
import { ClipsLaneContext, IDLE, type LaneGesture } from './clips-lane-context.ts';
import { CutHandle } from './cut-handle.tsx';
import { GestureMarker } from './gesture-marker.tsx';

function placePicture(subject: string, drop: PictureDrop) {
  if (drop.kind === 'insert') {
    studio().insertPicture(subject, drop.spot);
    return;
  }
  studio().assignSubject(drop.id, subject);
  studio().select('clip', drop.id);
}

export function ClipsLane() {
  const clips = useProject(p => p.clips);
  const tool = useStudio(s => s.view.tool);
  const { toBar, pxPerBar } = useTimeline();
  const [gesture, setGesture] = useState<LaneGesture>(IDLE);
  const laneRef = useRef<HTMLDivElement>(null);
  const barAt = (point: ClientPoint) => {
    const lane = laneRef.current?.getBoundingClientRect();
    return lane ? toBar(point.clientX - lane.left) : 0;
  };
  const cutBarAt = (point: ClientPoint) =>
    createSnapper(
      clips.map(clip => clip.id),
      pxPerBar,
    )(barAt(point)).bar;
  const dropAt = (point: ClientPoint) => pictureDropAt(clips, barAt(point), studio().view.snap);
  const showDrop = (e: DragEvent) => {
    if (!e.dataTransfer.types.includes(SUBJECT_DRAG_TYPE)) return;
    e.preventDefault();
    setGesture({ kind: 'dropping', drop: dropAt(e) });
  };
  return (
    <ClipsLaneContext value={{ gesture, setGesture, barAt, cutBarAt }}>
      <div
        ref={laneRef}
        className={`lane clips tool-${tool}`}
        style={{ height: LANE_HEIGHT.clips }}
        onPointerMove={e => {
          if (e.buttons) return;
          setGesture(tool === 'cut' || e.altKey ? { kind: 'cutting', bar: cutBarAt(e) } : IDLE);
        }}
        onPointerLeave={e => {
          if (!e.buttons) setGesture(IDLE);
        }}
        onDragEnter={showDrop}
        onDragOver={showDrop}
        onDragLeave={() => setGesture(IDLE)}
        onDrop={e => {
          setGesture(IDLE);
          const subject = e.dataTransfer.getData(SUBJECT_DRAG_TYPE);
          if (!subject) return;
          e.preventDefault();
          placePicture(subject, dropAt(e));
        }}
      >
        <LaneHead
          title="Image"
          tone="image"
          meta={`${clips.length} clips`}
          hint="Drag a clip onto another to swap them, or between two to move it · drag an edge to move the cut · C = cut tool · right-click for more"
        />
        {clips.map(clip => (
          <ClipBlock key={clip.id} clip={clip} />
        ))}
        {clips.slice(1).map((clip, index) => (
          <CutHandle key={clip.id} index={index + 1} clip={clip} />
        ))}
        <GestureMarker />
      </div>
    </ClipsLaneContext>
  );
}
