import { useEffect, useRef, useState, type DragEvent } from 'react';
import { SUBJECT_DRAG_TYPE } from '../../constants.ts';
import { isElementSubject } from '../../model/elements.ts';
import type { ShownClip } from '../../model/layers.ts';
import { mainPlaceOf, pictureIn } from '../../model/picture-places.ts';
import { BAR, BAR_START, clamp, tBar } from '../../model/song.ts';
import { playState, studio, usePlay, useStudio, type PlayState } from '../../store.ts';
import { carriedSubject } from '../library/subject-drag.ts';
import { replaceSubject } from '../media/picture-target.ts';
import { useClipView } from '../use-clip-view.ts';

const firstBarOf = ({ start }: ShownClip) => Math.max(start, BAR_START);

function keepInView(card: HTMLElement) {
  const isBrowsed = playState().playing && card.closest('.storyboard')?.matches(':hover');
  if (isBrowsed || carriedSubject()) return;
  card.scrollIntoView({ block: 'nearest' });
}

export function ShotCard({ clip, number }: { clip: ShownClip; number: number }) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [isDropTarget, setIsDropTarget] = useState(false);
  const { label, problem, picture } = useClipView(clip);
  const isSelected = useStudio(s => s.selection.kind === 'clip' && s.selection.id === clip.sourceId);
  const isUnderPlayhead = usePlay(({ t }) => tBar(t) >= clip.start && tBar(t) < clip.end);
  const place = mainPlaceOf(clip);
  const seconds = (clip.end - firstBarOf(clip)) * BAR;

  useEffect(() => {
    if (isUnderPlayhead && cardRef.current) keepInView(cardRef.current);
  }, [isUnderPlayhead]);

  const select = () => {
    studio().select('clip', clip.sourceId);
    studio().setView({ inspector: 'selection' });
  };
  const choosePicture = () => {
    if (!place) return;
    select();
    studio().setView({ picking: place });
  };
  const showDrop = (e: DragEvent) => {
    const canTake = place !== null || isElementSubject(carriedSubject() ?? '');
    if (!canTake || !e.dataTransfer.types.includes(SUBJECT_DRAG_TYPE)) return;
    e.preventDefault();
    setIsDropTarget(true);
  };
  const leaveDrop = (e: DragEvent) => {
    const isStillInside = e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget);
    if (!isStillInside) setIsDropTarget(false);
  };
  const drop = (e: DragEvent) => {
    setIsDropTarget(false);
    const subject = e.dataTransfer.getData(SUBJECT_DRAG_TYPE);
    if (!subject) return;
    e.preventDefault();
    replaceSubject({ clipId: clip.sourceId, subject });
    select();
  };

  return (
    <div
      ref={cardRef}
      className={`shot${isSelected ? ' on' : ''}${isDropTarget ? ' drop-on' : ''}`}
      onDragEnter={showDrop}
      onDragOver={showDrop}
      onDragLeave={leaveDrop}
      onDrop={drop}
    >
      <button
        className="shot-look"
        aria-pressed={isSelected}
        title={problem ? `${label} · ${problem}` : label}
        onClick={select}
        onDoubleClick={choosePicture}
      >
        <span className="shot-picture">
          {picture ? <img src={picture} alt="" draggable={false} /> : <i>✦</i>}
          {isUnderPlayhead && <ShotPlayhead clip={clip} />}
        </span>
        <span className="shot-name">
          <small>{number}</small>
          <b>{label}</b>
          <small>{seconds.toFixed(1)} s</small>
        </span>
      </button>
      {place && (
        <button className="shot-replace" onClick={choosePicture}>
          {pictureIn(clip, place) ? 'Replace' : 'Choose'}
        </button>
      )}
    </div>
  );
}

function ShotPlayhead({ clip }: { clip: ShownClip }) {
  const lineRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const place = ({ t }: PlayState) => {
      const first = firstBarOf(clip);
      const share = clamp((tBar(t) - first) / (clip.end - first), 0, 1);
      if (lineRef.current) lineRef.current.style.transform = `translateX(${share * 100}%)`;
    };
    place(playState());
    return usePlay.subscribe(place);
  }, [clip]);
  return <span ref={lineRef} className="shot-playhead" />;
}
