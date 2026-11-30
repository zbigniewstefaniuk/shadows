/* The top of the Selection tab: what you are editing, at a glance — a thumbnail or icon, its name, and where it
   sits in the song (clip 3 of 14 · Drop 1 · A · bars 25–33). */
import { useStudio, useProject } from '../../store.ts';
import { ELEMENTS } from '../../model/project.ts';
import { fmtBar, sectionAt } from '../../model/song.ts';
import { paramLabel } from '../timeline/labels.ts';
import { useCurrentClip } from './useCurrentClip.ts';

export function SelectionHeader() {
  const selection = useStudio(s => s.selection);
  if (selection.kind === 'emitter') return <EmitterHeader id={selection.id} />;
  if (selection.kind === 'key') return <KeyHeader ids={selection.ids} path={selection.path} />;
  return <ClipHeader />;
}

const bars = (a: number, b: number) => `bars ${fmtBar(a)}–${fmtBar(b)}`;

function ClipHeader() {
  const clip = useCurrentClip(),
    media = useStudio(s => s.media),
    count = useProject(p => p.clips.length),
    index = useProject(p => p.clips.findIndex(c => c.id === clip?.id));
  if (!clip) return null;
  const item = media.find(m => m.id === clip.subject),
    name = item?.label || ELEMENTS[clip.subject] || clip.subject;
  return (
    <div className="selhead">
      <div className="selhead-thumb">
        {item?.type === 'photo' ? (
          <img src={`/${item.src}`} alt="" />
        ) : item?.type === 'video' ? (
          <video src={`/${item.src}#t=0.5`} muted preload="metadata" />
        ) : (
          <i className="selhead-icon">✦</i>
        )}
      </div>
      <div className="selhead-text">
        <b>{name}</b>
        <small>
          Clip {index + 1} of {count} · {sectionAt(clip.start)[2]} · {bars(clip.start, clip.end)}
        </small>
      </div>
    </div>
  );
}

function EmitterHeader({ id }: { id: string }) {
  const e = useProject(p => p.emitters.find(x => x.id === id));
  if (!e) return null;
  return (
    <div className="selhead">
      <div className="selhead-thumb emitter">
        <i className="selhead-icon">✺</i>
      </div>
      <div className="selhead-text">
        <b>{e.name}</b>
        <small>
          Emitter · {e.mode === 'explode' ? 'burst' : 'continuous'} · {sectionAt(e.start)[2]} · {bars(e.start, e.end)}
        </small>
      </div>
    </div>
  );
}

function KeyHeader({ ids, path }: { ids: string[]; path: string | null }) {
  const emitters = useProject(p => p.emitters);
  return (
    <div className="selhead">
      <div className="selhead-thumb key">
        <i className="selhead-icon">◆</i>
      </div>
      <div className="selhead-text">
        <b>
          {ids.length} keyframe{ids.length === 1 ? '' : 's'}
        </b>
        <small>{path ? paramLabel({ emitters }, path) : 'several settings'}</small>
      </div>
    </div>
  );
}
