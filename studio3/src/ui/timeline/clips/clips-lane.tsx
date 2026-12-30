import { useRef, type DragEvent } from 'react';
import { LANE_HEIGHT, SUBJECT_DRAG_TYPE } from '../../../constants.ts';
import { currentProject, studio, useProject, useStudio } from '../../../store.ts';
import type { ClientPoint } from '../layout.ts';
import { LaneHead } from '../lane-head.tsx';
import { createSnapper } from '../snapping.ts';
import { useTimeline } from '../timeline-context.ts';
import { ClipBlock } from './clip-block.tsx';
import { pictureDropAt, type PictureDrop } from './clip-drop.ts';
import { ClipsLaneContext } from './clips-lane-context.ts';
import { CutHandle } from './cut-handle.tsx';
import { GestureMarker } from './gesture-marker.tsx';
import { IDLE, setLaneGesture } from './lane-gesture.ts';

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
  const { axisRef } = useTimeline();
  const laneRef = useRef<HTMLDivElement>(null);
  const barAt = (point: ClientPoint) => {
    const lane = laneRef.current?.getBoundingClientRect();
    return lane ? axisRef.current.toBar(point.clientX - lane.left) : 0;
  };
  const cutBarAt = (point: ClientPoint) =>
    createSnapper(
      currentProject().clips.map(clip => clip.id),
      axisRef.current.pxPerBar,
    )(barAt(point)).bar;
  const dropAt = (point: ClientPoint) => pictureDropAt(currentProject().clips, barAt(point), studio().view.snap);
  const showDrop = (e: DragEvent) => {
    if (!e.dataTransfer.types.includes(SUBJECT_DRAG_TYPE)) return;
    e.preventDefault();
    setLaneGesture({ kind: 'dropping', drop: dropAt(e) });
  };
  return (
    <ClipsLaneContext value={{ barAt, cutBarAt }}>
      <div
        ref={laneRef}
        className={`lane clips tool-${tool}`}
        style={{ height: LANE_HEIGHT.clips }}
        onPointerMove={e => {
          if (e.buttons) return;
          setLaneGesture(tool === 'cut' || e.altKey ? { kind: 'cutting', bar: cutBarAt(e) } : IDLE);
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
