import { TRANS } from '../../../model/project.ts';
import { BEAT, BEATS_PER_BAR, clamp } from '../../../model/song.ts';
import type { Clip } from '../../../model/types.ts';
import { studio, useProject } from '../../../store.ts';
import { captureDrag } from '../pointer.ts';
import { useTimeline } from '../timeline-context.ts';

export function ClipTransition({ clip }: { clip: Clip }) {
  const { pxPerBar } = useTimeline();
  const opensTheFilm = useProject(p => p.clips[0].id === clip.id);
  const { kind, beats, lead } = clip.trans;
  const pxPerBeat = pxPerBar / BEATS_PER_BAR;
  if (beats <= 0 || (kind === 'none' && opensTheFilm)) return null;
  const left = -lead * pxPerBeat;
  const startDrag = captureDrag(
    () => beats,
    (dx, beatsBefore, ev) => {
      const raw = beatsBefore + dx / pxPerBeat;
      const wanted = clamp(ev.altKey ? Math.round(raw * 100) / 100 : Math.round(raw * 2) / 2, 0.5, 32);
      const change = wanted - beatsBefore;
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
  return (
    <div
      className={'tr' + (kind === 'none' ? ' soft' : '')}
      style={{ left: Math.max(0, left), width: beats * pxPerBeat + Math.min(0, left) }}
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
