import type { PointerEvent } from 'react';
import { TRANS } from '../../../model/project.ts';
import { BEAT, BEATS_PER_BAR, clamp } from '../../../model/song.ts';
import type { Clip } from '../../../model/types.ts';
import { studio, useProject } from '../../../store.ts';
import { captureDrag } from '../pointer.ts';
import { useTimeline } from '../timeline-context.ts';
import { beatsWideInside } from './clip-size.ts';

export function ClipTransition({ clip }: { clip: Clip }) {
  const { axisRef } = useTimeline();
  const opensTheFilm = useProject(p => p.clips[0].id === clip.id);
  const { kind, beats, lead } = clip.trans;
  if (beats <= 0 || (kind === 'none' && opensTheFilm)) return null;
  const startDrag = (event: PointerEvent<HTMLElement>) => {
    const pxPerBeat = axisRef.current.pxPerBar / BEATS_PER_BAR;
    captureDrag(
      event,
      (dx, ev) => {
        const raw = beats + dx / pxPerBeat;
        const wanted = clamp(ev.altKey ? Math.round(raw * 100) / 100 : Math.round(raw * 2) / 2, 0.5, 32);
        const change = wanted - beats;
        studio().setClip(clip.id, { trans: { beats: wanted } }, 'trlen' + clip.id);
        studio().setDrag({
          x: ev.clientX,
          y: ev.clientY,
          title: TRANS[kind],
          text: `${wanted} beats · ${(wanted * BEAT).toFixed(2)} s`,
          delta: `Δ ${change >= 0 ? '+' : ''}${change} beats`,
        });
      },
      () => studio().setDrag(null),
    );
  };
  return (
    <div
      className={'tr' + (kind === 'none' ? ' soft' : '')}
      style={{
        left: beatsWideInside(clip, Math.max(0, -lead)),
        width: beatsWideInside(clip, beats - Math.max(0, lead)),
      }}
    >
      <span className="tr-name">{TRANS[kind]}</span>
      <div
        className="tr-grip"
        title="Drag to change the transition length (Alt: no snapping)"
        onPointerDown={startDrag}
      />
    </div>
  );
}
