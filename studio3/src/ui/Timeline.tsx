/* the timeline: toolbar on top, then the lanes on one shared, zoomable time axis (parts live in ./timeline/) */
import { useRef, useState } from 'react';
import { useStudio, useProject } from '../store.ts';
import { ContextMenu, type MenuEntry } from './controls/ContextMenu.tsx';
import { BAR_START, BAR_END, snapBar } from '../model/song.ts';
import { paramSpec } from '../model/project.ts';
import { PAD, LEFT, LANE, NO_KEYS, timeAxis, type OpenKeyMenu, type OpenMenu } from './timeline/layout.ts';
import { animatedPaths, paramLabel } from './timeline/labels.ts';
import { keyMenu } from './timeline/keyMenu.ts';
import { useElementWidth } from './timeline/useElementWidth.ts';
import { usePlayhead } from './timeline/usePlayhead.ts';
import { useScrub } from './timeline/useScrub.ts';
import { useCtrlWheelZoom } from './timeline/useCtrlWheelZoom.ts';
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

export default function Timeline() {
  const project = useProject(p => p),
    media = useStudio(s => s.media),
    view = useStudio(s => s.view),
    setView = useStudio(s => s.setView),
    selection = useStudio(s => s.selection),
    select = useStudio(s => s.select),
    focusParam = useStudio(s => s.focusParam);
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuEntry[] } | null>(null);

  /* zoom: pxPerBar 0 (or anything below "fit") shows the whole song */
  const bodyRef = useRef<HTMLDivElement>(null),
    bodyWidth = useElementWidth(bodyRef, 1000);
  const fitPxPerBar = (bodyWidth - LEFT - PAD) / (BAR_END - BAR_START),
    pxPerBar = view.pxPerBar > 0 ? Math.max(fitPxPerBar, view.pxPerBar) : fitPxPerBar;
  const { toX, toBar, width } = timeAxis(pxPerBar);
  const snap = (bar: number) => snapBar(bar, view.snap);
  const playheadRef = usePlayhead(bodyRef, pxPerBar, toX);
  const scrub = useScrub(bodyRef, toBar);
  useCtrlWheelZoom(bodyRef, pxPerBar, fitPxPerBar);

  const animated = animatedPaths(project.anim);
  /** the parameter in the graph lane: the focused one, else the first animated one */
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
            blade={!!view.blade}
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
          />
          {view.graphOpen ? (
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
          {view.airOpen ? (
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
            <div className="lane" style={{ height: LANE.em }}>
              <LaneHead title="Emitters" meta="none yet" hint="Add one from the Library or with “Add emitter”" />
              <div className="lane-empty">Add an emitter from the Library or with “Add emitter”</div>
            </div>
          )}
          {view.loop && (
            <div
              className="loop-band"
              style={{ left: toX(view.loop.a), width: toX(view.loop.b) - toX(view.loop.a) }}
              title="Looping this span (L stops)"
            />
          )}
          <div className="playhead" ref={playheadRef} />
        </div>
      </div>
      <DragTip />
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} />}
    </div>
  );
}

/* an expert lane folded to one line: its name and what it holds; a click opens it */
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
    <div className="lane folded" style={{ height: LANE.folded }} onClick={onOpen} title={hint}>
      <LaneHead title={title} tone={tone} meta={meta} hint={hint} open={false} onToggle={onOpen} />
    </div>
  );
}
