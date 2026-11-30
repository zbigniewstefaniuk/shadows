/* the image lane: one block per clip, drop a subject on a clip to assign it, drag the edges between clips to move the cut */
import { useRef, useState } from 'react';
import { useStudio, studio, playState, currentProject, type StudioState } from '../../store.ts';
import { seek } from '../../runtime.ts';
import { BAR_END, BEAT, barT, fmtBar, fmt, clamp } from '../../model/song.ts';
import { CAMP, ELEMENTS, LOOKS, TRANS } from '../../model/project.ts';
import type { Clip, MediaItem, Selection } from '../../model/types.ts';
import type { MenuEntry } from '../controls/ContextMenu.tsx';
import { captureDrag } from './pointer.ts';
import { LANE, type ClientPoint, type NumFn, type OpenMenu } from './layout.ts';
import { LaneHead } from './LaneHead.tsx';

export function ClipsLane({
  clips,
  media,
  toX,
  toBar,
  snap,
  selection,
  select,
  blade,
  openMenu,
}: {
  clips: Clip[];
  media: MediaItem[];
  toX: NumFn;
  toBar: NumFn;
  snap: NumFn;
  selection: Selection;
  select: StudioState['select'];
  /** cut tool on: clicking a clip splits it at the pointer */
  blade: boolean;
  openMenu: OpenMenu;
}) {
  const moveBoundary = useStudio(s => s.moveBoundary),
    assignSubject = useStudio(s => s.assignSubject),
    setClip = useStudio(s => s.setClip),
    setView = useStudio(s => s.setView);
  /** the clip a subject is being dragged over */
  const [dropTarget, setDropTarget] = useState<string | null>(null),
    /** where the cut tool's line is (null: hidden) */
    [bladeX, setBladeX] = useState<number | null>(null),
    laneRef = useRef<HTMLDivElement>(null);
  /** the bar under the pointer */
  const barAt = (e: ClientPoint) => {
    const r = laneRef.current?.getBoundingClientRect();
    return r ? toBar(e.clientX - r.left) : 0;
  };
  const cutAt = (bar: number) => studio().splitAt(barT(bar)); // splitAt snaps to the grid
  const goToClipStart = (clip: Clip) => seek(barT(Math.max(clip.start, -0.2)) + 0.01);
  const clipMenu = (e: ClientPoint, clip: Clip): MenuEntry[] => {
    const bar = barAt(e);
    return [
      { label: `Split here (bar ${fmtBar(snap(bar))})`, shortcut: 'Alt-click', onClick: () => cutAt(bar) },
      { label: 'Split at playhead', shortcut: 'B', onClick: () => studio().splitAt(playState().t) },
      '-',
      { label: 'Go to clip start', onClick: () => goToClipStart(clip) },
      '-',
      {
        label: 'Delete clip (the one before takes its place)',
        shortcut: 'Del',
        danger: true,
        disabled: clips.length < 2,
        onClick: () => studio().deleteClip(clip.id),
      },
    ];
  };
  /** drag the cut in front of clips[index] (Alt: no snapping), with a live readout */
  const startCutDrag = (index: number, clip: Clip) =>
    captureDrag(
      () => clip.start,
      (dx, start, ev) => {
        const raw = start + dx / (toX(1) - toX(0));
        moveBoundary(index, ev.altKey ? raw : snap(raw), 'edge' + index);
        const now = currentProject().clips[index]?.start ?? raw,
          beats = (now - start) * 4;
        studio().setDrag({
          x: ev.clientX,
          y: ev.clientY,
          title: 'Cut',
          text: `bar ${fmtBar(now)} · ${fmt(barT(now))}`,
          delta: `Δ ${beats >= 0 ? '+' : ''}${beats.toFixed(2)} beats`,
        });
      },
      () => studio().setDrag(null),
    );
  /** drag the transition band's right end to change its length in beats (half-beat steps; Alt: free) */
  const startTransitionDrag = (clip: Clip) =>
    captureDrag(
      () => clip.trans.beats,
      (dx, beats0, ev) => {
        const raw = beats0 + dx / ((toX(1) - toX(0)) / 4),
          beats = clamp(ev.altKey ? Math.round(raw * 100) / 100 : Math.round(raw * 2) / 2, 0.5, 32);
        setClip(clip.id, { trans: { beats } }, 'trlen' + clip.id);
        const d = beats - beats0;
        studio().setDrag({
          x: ev.clientX,
          y: ev.clientY,
          title: TRANS[clip.trans.kind],
          text: `${beats} beats · ${(beats * BEAT).toFixed(2)} s`,
          delta: `Δ ${d >= 0 ? '+' : ''}${d} beats`,
        });
      },
      () => studio().setDrag(null),
    );
  return (
    <div
      ref={laneRef}
      className={'lane clips' + (blade ? ' blade' : '')}
      style={{ height: LANE.clips }}
      onPointerMove={e => setBladeX(blade || e.altKey ? toX(snap(barAt(e))) : null)}
      onPointerLeave={() => setBladeX(null)}
    >
      <LaneHead
        title="Image"
        tone="image"
        meta={`${clips.length} clips`}
        hint="Drag a clip to move it, its edges to trim · C = cut tool · right-click for more"
      />
      {bladeX !== null && <div className="blade-line" style={{ left: bladeX }} />}
      {clips.map((clip, index) => {
        const item = media.find(m => m.id === clip.subject),
          kind = item ? item.type : 'element',
          label = (item && item.label) || ELEMENTS[clip.subject] || clip.subject,
          left = toX(clip.start),
          width = toX(Math.min(clip.end, BAR_END)) - left;
        /* the transition's span inside the clip (it may start before the cut by `lead` beats) */
        const transitionWidth =
            clip.trans.kind !== 'none' || index > 0 ? (clip.trans.beats / 4) * (toX(1) - toX(0)) : 0,
          transitionLeft = -(clip.trans.lead / 4) * (toX(1) - toX(0));
        return (
          <div
            key={clip.id}
            className={`clip ${kind}` + (selection.kind === 'clip' && selection.id === clip.id ? ' on' : '')}
            style={{
              left,
              width: Math.max(2, width - 1),
              outline: dropTarget === clip.id ? '2px solid var(--blue)' : undefined,
            }}
            onPointerDown={e => {
              if (e.button !== 0) return;
              if (blade || e.altKey) {
                cutAt(barAt(e));
                return;
              }
              select('clip', clip.id);
              setView({ inspector: 'selection' });
            }}
            onDoubleClick={() => {
              if (!blade) goToClipStart(clip);
            }}
            onContextMenu={e => {
              e.preventDefault();
              select('clip', clip.id);
              openMenu(e.clientX, e.clientY, clipMenu(e, clip));
            }}
            onDragOver={e => {
              e.preventDefault();
              setDropTarget(clip.id);
            }}
            onDragLeave={() => setDropTarget(null)}
            onDrop={e => {
              e.preventDefault();
              setDropTarget(null);
              const subject = e.dataTransfer.getData('text/x-subject');
              if (subject) {
                assignSubject(clip.id, subject);
                select('clip', clip.id);
              }
            }}
            title={`${label} · ${TRANS[clip.trans.kind]} in · ${CAMP[clip.camera]?.label ?? clip.camera} · ${LOOKS[clip.look]?.label ?? clip.look}`}
          >
            {item && item.type === 'photo' && (
              <div className="thumb strip" style={{ backgroundImage: `url(/${item.src})` }} />
            )}
            {item && item.type === 'video' && (
              <video className="thumb vid" src={`/${item.src}#t=0.5`} muted preload="metadata" />
            )}
            {transitionWidth > 0 && (
              <div
                className={'tr' + (clip.trans.kind === 'none' ? ' soft' : '')}
                style={{ left: Math.max(0, transitionLeft), width: transitionWidth + Math.min(0, transitionLeft) }}
              >
                <span className="tr-name">{TRANS[clip.trans.kind]}</span>
                <div
                  className="tr-grip"
                  title="Drag to change the transition length (Alt: no snapping)"
                  onPointerDown={startTransitionDrag(clip)}
                />
              </div>
            )}
            <div className="cl">{label}</div>
            <div className="cs">
              {CAMP[clip.camera]?.label ?? clip.camera} · {LOOKS[clip.look]?.label ?? clip.look}
            </div>
          </div>
        );
      })}
      {clips.slice(1).map((clip, i) => (
        <div
          key={'e' + clip.id}
          className="edge"
          style={{ left: toX(clip.start) }}
          title="Drag to move the cut (Alt: no snapping)"
          onPointerDown={startCutDrag(i + 1, clip)}
        />
      ))}
    </div>
  );
}
