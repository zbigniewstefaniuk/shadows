import { useRef, useState } from 'react';
import { useStudio, useProject, type FoldableLane } from '../store.ts';
import { ContextMenu, type MenuEntry } from './controls/context-menu.tsx';
import { BAR_START, BAR_END } from '../model/song.ts';
import { timeAxis, type OpenMenu } from './timeline/layout.ts';
import { paramLabel } from './timeline/labels.ts';
import { keyMenu } from './timeline/key-menu.ts';
import { useElementWidth } from './timeline/use-element-width.ts';
import { usePlayhead } from './timeline/use-playhead.ts';
import { useScrub } from './timeline/use-scrub.ts';
import { useAnchoredZoom } from './timeline/use-anchored-zoom.ts';
import { useEdgeAutoScroll } from './timeline/use-edge-auto-scroll.ts';
import { ResizeHandle } from './timeline/resize-handle.tsx';
import { TimelineBar } from './timeline/timeline-bar.tsx';
import { TimelineContext, useTimeline } from './timeline/timeline-context.ts';
import { useGraphPath, useLaneFold } from './timeline/use-timeline-state.ts';
import { Ruler } from './timeline/ruler.tsx';
import { ClipsLane } from './timeline/clips/clips-lane.tsx';
import { AudioLane } from './timeline/audio-lane.tsx';
import { OverviewLane } from './timeline/overview-lane.tsx';
import { GraphLane } from './timeline/graph-lane.tsx';
import { AirLane } from './timeline/air-lane.tsx';
import { EmitterLane } from './timeline/emitter-lane.tsx';
import { DragTip } from './timeline/drag-tip.tsx';
import { LaneHead } from './timeline/lane-head.tsx';
import { LANE_HEIGHT, TIMELINE_LEFT, TIMELINE_PADDING } from '../constants.ts';

export default function Timeline() {
  const zoom = useStudio(s => s.view.pxPerBar);
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuEntry[] } | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const bodyWidth = useElementWidth(bodyRef, 1000);
  const fitPxPerBar = (bodyWidth - TIMELINE_LEFT - TIMELINE_PADDING) / (BAR_END - BAR_START);
  const pxPerBar = zoom > 0 ? Math.max(fitPxPerBar, zoom) : fitPxPerBar;
  const axis = timeAxis(pxPerBar);
  const playheadRef = usePlayhead(bodyRef, axis.toX);
  const scrub = useScrub(bodyRef, axis.toBar);
  useAnchoredZoom(bodyRef, pxPerBar, fitPxPerBar);
  useEdgeAutoScroll(bodyRef);
  const openMenu: OpenMenu = (x, y, items) => setMenu({ x, y, items });

  return (
    <TimelineContext
      value={{
        ...axis,
        pxPerBar,
        fitPxPerBar,
        scrub,
        openMenu,
        openKeyMenu: (x, y, ids, target) => openMenu(x, y, keyMenu(ids, target)),
      }}
    >
      <div className="timeline">
        <ResizeHandle />
        <TimelineBar />
        <div className="tl-body" ref={bodyRef}>
          <div className="tl-inner" style={{ width: axis.width }}>
            <Ruler />
            <ClipsLane />
            <AudioLane />
            <OverviewLane />
            <GraphSlot />
            <AirSlot />
            <EmitterLanes />
            <LoopBand />
            <SnapGuide />
            <div className="playhead" ref={playheadRef} />
          </div>
        </div>
        <DragTip />
        {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} />}
      </div>
    </TimelineContext>
  );
}

function GraphSlot() {
  const path = useGraphPath();
  const label = useProject(p => paramLabel(p, path));
  const keyCount = useProject(p => p.anim[path]?.length ?? 0);
  if (useLaneFold('graphLane').state === 'open') return <GraphLane key={path} path={path} />;
  return (
    <FoldedLane
      lane="graphLane"
      title={label}
      tone="graph"
      meta={keyCount ? `graph · ${keyCount} keys` : 'graph'}
      hint="The keyframe graph of the setting chosen under Graph · click to open"
    />
  );
}

function AirSlot() {
  if (useLaneFold('airLane').state === 'open') return <AirLane />;
  return (
    <FoldedLane
      lane="airLane"
      title="Air"
      tone="air"
      meta="speed · fall-off · wind"
      hint="Air speed against the fall-off speed, and the wind · click to open"
    />
  );
}

function EmitterLanes() {
  const emitters = useProject(p => p.emitters);
  if (emitters.length) return emitters.map(emitter => <EmitterLane key={emitter.id} emitter={emitter} />);
  return (
    <div className="lane" style={{ height: LANE_HEIGHT.em }}>
      <LaneHead title="Emitters" meta="none yet" hint="Add one from the Library or with “Add emitter”" />
      <div className="lane-empty">Add an emitter from the Library or with “Add emitter”</div>
    </div>
  );
}

function LoopBand() {
  const { toX } = useTimeline();
  const loop = useStudio(s => s.view.loop);
  if (!loop) return null;
  return (
    <div
      className="loop-band"
      style={{ left: toX(loop.a), width: toX(loop.b) - toX(loop.a) }}
      title="Looping this span (L stops)"
    />
  );
}

function SnapGuide() {
  const { toX } = useTimeline();
  const target = useStudio(s => s.drag?.snappedTo);
  return target ? <div className="snap-guide" style={{ left: toX(target.bar) }} /> : null;
}

interface FoldedLaneProps {
  lane: FoldableLane;
  title: string;
  tone: string;
  meta: string;
  hint: string;
}

function FoldedLane({ lane, title, tone, meta, hint }: FoldedLaneProps) {
  const fold = useLaneFold(lane);
  return (
    <div className="lane folded" style={{ height: LANE_HEIGHT.folded }} onClick={fold.toggle} title={hint}>
      <LaneHead title={title} tone={tone} meta={meta} hint={hint} fold={fold} />
    </div>
  );
}
