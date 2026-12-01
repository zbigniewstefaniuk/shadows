import { useRef, useState } from 'react';
import { useStudio, useProject } from '../store.ts';
import { ContextMenu, type MenuEntry } from './controls/ContextMenu.tsx';
import { BAR_START, BAR_END, snapBar } from '../model/song.ts';
import { paramSpec } from '../model/project.ts';
import { NO_KEYS, timeAxis, type OpenKeyMenu, type OpenMenu } from './timeline/layout.ts';
import { animatedPaths, paramLabel } from './timeline/labels.ts';
import { keyMenu } from './timeline/keyMenu.ts';
import { useElementWidth } from './timeline/useElementWidth.ts';
import { usePlayhead } from './timeline/usePlayhead.ts';
import { useScrub } from './timeline/useScrub.ts';
import { useCtrlWheelZoom } from './timeline/useCtrlWheelZoom.ts';
import { useEdgeAutoScroll } from './timeline/useEdgeAutoScroll.ts';
import { ResizeHandle } from './timeline/ResizeHandle.tsx';
import { TimelineBar } from './timeline/TimelineBar.tsx';
import { Ruler } from './timeline/Ruler.tsx';
import { ClipsLane } from './timeline/ClipsLane.tsx';
import { AudioLane } from './timeline/AudioLane.tsx';
import { OverviewLane } from './timeline/OverviewLane.tsx';
import { GraphLane } from './timeline/GraphLane.tsx';
import { AirLane } from './timeline/AirLane.tsx';
import { EmitterLane } from './timeline/EmitterLane.tsx';
import { DragTip } from './timeline/DragTip.tsx';
import { LaneHead } from './timeline/LaneHead.tsx';
import { LANE_HEIGHT, TIMELINE_LEFT, TIMELINE_PADDING } from '../constants.ts';

export default function Timeline() {
  const project = useProject(p => p);
  const media = useStudio(s => s.media);
  const zoom = useStudio(s => s.view.pxPerBar);
  const snapMode = useStudio(s => s.view.snap);
  const blade = useStudio(s => !!s.view.blade);
  const graphOpen = useStudio(s => !!s.view.graphOpen);
  const airOpen = useStudio(s => !!s.view.airOpen);
  const loop = useStudio(s => s.view.loop);
  const setView = useStudio(s => s.setView);
  const selection = useStudio(s => s.selection);
  const select = useStudio(s => s.select);
  const focusParam = useStudio(s => s.focusParam);
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuEntry[] } | null>(null);

  const bodyRef = useRef<HTMLDivElement>(null);
  const bodyWidth = useElementWidth(bodyRef, 1000);
  const fitPxPerBar = (bodyWidth - TIMELINE_LEFT - TIMELINE_PADDING) / (BAR_END - BAR_START);
  const pxPerBar = zoom > 0 ? Math.max(fitPxPerBar, zoom) : fitPxPerBar;
  const { toX, toBar, width } = timeAxis(pxPerBar);
  const snap = (bar: number) => snapBar(bar, snapMode);
  const playheadRef = usePlayhead(bodyRef, pxPerBar, toX);
  const scrub = useScrub(bodyRef, toBar);
  useCtrlWheelZoom(bodyRef, pxPerBar, fitPxPerBar);
  useEdgeAutoScroll(bodyRef);
  const guideBar = useStudio(s => s.drag?.guideBar);

  const animated = animatedPaths(project.anim);
  const graphPath = paramSpec(focusParam) ? focusParam : animated[0] || 'motion.rotY';
  const selectedKeyIds = selection.kind === 'key' ? selection.ids : NO_KEYS;
  const openMenu: OpenMenu = (x, y, items) => setMenu({ x, y, items });
  const openKeyMenu: OpenKeyMenu = (x, y, ids, target) => openMenu(x, y, keyMenu(ids, target));

  return (
    <div className="timeline">
      <ResizeHandle />
      <TimelineBar
        selectedKeyIds={selectedKeyIds}
        graphPath={graphPath}
        animatedPaths={animated}
        pxPerBar={pxPerBar}
        fitPxPerBar={fitPxPerBar}
      />
      <div className="tl-body" ref={bodyRef}>
        <div className="tl-inner" style={{ width }}>
          <Ruler toX={toX} width={width} pxPerBar={pxPerBar} scrub={scrub} />
          <ClipsLane
            clips={project.clips}
            media={media}
            toX={toX}
            toBar={toBar}
            snap={snap}
            selection={selection}
            select={select}
            blade={blade}
            openMenu={openMenu}
          />
          <AudioLane toX={toX} toBar={toBar} width={width} scrub={scrub} />
          <OverviewLane
            anim={project.anim}
            emitters={project.emitters}
            paths={animated}
            toX={toX}
            toBar={toBar}
            width={width}
            selectedKeyIds={selectedKeyIds}
            graphPath={graphPath}
            openKeyMenu={openKeyMenu}
            openMenu={openMenu}
          />
          {graphOpen ? (
            <GraphLane
              key={graphPath}
              keys={project.anim[graphPath]}
              emitters={project.emitters}
              path={graphPath}
              toX={toX}
              toBar={toBar}
              width={width}
              selectedKeyIds={selectedKeyIds}
              openKeyMenu={openKeyMenu}
              openMenu={openMenu}
              onCollapse={() => setView({ graphOpen: false })}
            />
          ) : (
            <FoldedLane
              title={paramLabel(project, graphPath)}
              tone="graph"
              meta={project.anim[graphPath] ? `graph · ${project.anim[graphPath].length} keys` : 'graph'}
              hint="The keyframe graph of the setting chosen under Graph · click to open"
              onOpen={() => setView({ graphOpen: true })}
            />
          )}
          {airOpen ? (
            <AirLane
              anim={project.anim}
              clips={project.clips}
              grip={project.scene.grip}
              wind={project.scene.wind}
              faceCam={project.scene.faceCam}
              windDir={project.scene.windDir}
              windElev={project.scene.windElev}
              toX={toX}
              toBar={toBar}
              width={width}
              selectedKeyIds={selectedKeyIds}
              openKeyMenu={openKeyMenu}
              onCollapse={() => setView({ airOpen: false })}
            />
          ) : (
            <FoldedLane
              title="Air"
              tone="air"
              meta="speed · fall-off · wind"
              hint="Air speed against the fall-off speed, and the wind · click to open"
              onOpen={() => setView({ airOpen: true })}
            />
          )}
          {project.emitters.map(emitter => (
            <EmitterLane
              key={emitter.id}
              emitter={emitter}
              toX={toX}
              snap={snap}
              selection={selection}
              select={select}
            />
          ))}
          {!project.emitters.length && (
            <div className="lane" style={{ height: LANE_HEIGHT.em }}>
              <LaneHead title="Emitters" meta="none yet" hint="Add one from the Library or with “Add emitter”" />
              <div className="lane-empty">Add an emitter from the Library or with “Add emitter”</div>
            </div>
          )}
          {loop && (
            <div
              className="loop-band"
              style={{ left: toX(loop.a), width: toX(loop.b) - toX(loop.a) }}
              title="Looping this span (L stops)"
            />
          )}
          {guideBar !== undefined && <div className="snap-guide" style={{ left: toX(guideBar) }} />}
          <div className="playhead" ref={playheadRef} />
        </div>
      </div>
      <DragTip />
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} />}
    </div>
  );
}

function FoldedLane({
  title,
  tone,
  meta,
  hint,
  onOpen,
}: {
  title: string;
  tone: string;
  meta: string;
  hint: string;
  onOpen: () => void;
}) {
  return (
    <div className="lane folded" style={{ height: LANE_HEIGHT.folded }} onClick={onOpen} title={hint}>
      <LaneHead title={title} tone={tone} meta={meta} hint={hint} open={false} onToggle={onOpen} />
    </div>
  );
}
