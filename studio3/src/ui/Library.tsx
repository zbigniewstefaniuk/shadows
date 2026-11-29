import { useState, useRef } from 'react';
import { useStudio, playState, useProject } from '../store.ts';
import { Segmented, Icon, I } from './controls.tsx';
import { ELEMENTS, EMITTER_PRESET_LABELS, type EmitterPreset } from '../model/project.ts';
import { tBar } from '../model/song.ts';
import { invalidateMedia } from '../runtime.ts';
import type { JobState, MediaItem } from '../model/types.ts';
import { errMsg } from '../util.ts';

/* /api/media replies */
interface MediaReply {
  media?: MediaItem[];
  entry?: MediaItem;
  error?: string;
}
const EMDESC: Record<EmitterPreset, string> = {
  sparks: 'Explode · radial sparks on a hit',
  ring: 'Explode · flat shockwave',
  embers: 'Continuous · rising, flickering',
  dust: 'Continuous · slow volumetric haze',
  logo: 'Continuous · traces the Experts Only outline',
  shed: 'Continuous · peels particles off the current image',
};
export default function Library() {
  const tab = useStudio(s => s.view.library),
    setView = useStudio(s => s.setView);
  return (
    <div className="library">
      <div className="phead">
        <Segmented
          value={tab}
          options={{ media: 'Media', elements: 'Elements', emitters: 'Emitters' }}
          onChange={v => setView({ library: v })}
        />
      </div>
      {tab === 'media' && <Media />}
      {tab === 'elements' && <Elements />}
      {tab === 'emitters' && <Emitters />}
    </div>
  );
}
function useAssign() {
  const sel = useStudio(s => s.selection),
    clips = useProject(p => p.clips),
    assign = useStudio(s => s.assignSubject),
    select = useStudio(s => s.select);
  return (id: string) => {
    let c = sel.kind === 'clip' && sel.id ? clips.find(x => x.id === sel.id) : undefined;
    if (!c) {
      const b = tBar(playState().t);
      c = clips.find(x => b < x.end) || clips[clips.length - 1];
    }
    assign(c.id, id);
    select('clip', c.id);
  };
}
/** rough RGB-D time: ~0.3 s per frame at up to 30 fps */
const depthMinutes = (m: MediaItem) => Math.max(1, Math.round(((m.duration ?? 8) * 30 * 0.3) / 60));
/** the tile badge: the AI depth job's state, else what the item is */
function badgeText(m: MediaItem, job: JobState | undefined) {
  if (job === 'queued') return 'depth queued';
  if (job === 'running') return m.type === 'video' ? 'RGB-D…' : 'depth…';
  if (job === 'error') return 'depth failed ↻';
  if (m.type === 'photo') return m.id;
  return '▶ ' + (m.duration ? m.duration.toFixed(1) + 's' : '') + (m.rgbd ? ' · 3D' : '');
}
/* uploads live outside the component (plain async code; React Compiler only optimizes render logic) */
async function importFiles(
  files: File[],
  {
    setBusy,
    setMedia,
    setStatus,
  }: { setBusy: (s: string) => void; setMedia: (m: MediaItem[]) => void; setStatus: (s: string) => void },
) {
  for (const f of files) {
    if (!/^(image|video)\//.test(f.type)) continue;
    setBusy(`Importing ${f.name}…`);
    try {
      const r = await fetch('/api/media/upload?name=' + encodeURIComponent(f.name), { method: 'POST', body: f }),
        j = (await r.json()) as MediaReply;
      if (!r.ok || j.error || !j.media || !j.entry) throw new Error(j.error || r.statusText);
      setMedia(j.media);
      setStatus(
        j.entry.type === 'photo'
          ? `Imported ${j.entry.label} — its AI depth map is being made.`
          : `Imported ${j.entry.label} — AI depth (RGB-D) takes about ${depthMinutes(j.entry)} min; the clip plays flat until then.`,
      );
    } catch (e) {
      setStatus('Import failed: ' + errMsg(e));
    }
  }
  setBusy('');
}
function Media() {
  const media = useStudio(s => s.media),
    jobs = useStudio(s => s.jobs),
    setMedia = useStudio(s => s.setMedia),
    setStatus = useStudio(s => s.setStatus),
    assign = useAssign();
  const [over, setOver] = useState(false),
    [busy, setBusy] = useState(''),
    file = useRef<HTMLInputElement>(null);
  const upload = (files: File[]) => importFiles(files, { setBusy, setMedia, setStatus });
  const rename = async (m: MediaItem) => {
    const label = prompt('Name', m.label);
    if (!label || label === m.label) return;
    const r = (await fetch('/api/media/' + m.id, { method: 'PATCH', body: JSON.stringify({ label }) }).then(res =>
      res.json(),
    )) as MediaReply;
    if (r.media) setMedia(r.media);
  };
  const remove = async (m: MediaItem) => {
    if (!confirm(`Remove “${m.label}” from the library? (The file moves to assets/media/_removed.)`)) return;
    const r = (await fetch('/api/media/' + m.id, { method: 'DELETE' }).then(res => res.json())) as MediaReply;
    if (r.media) {
      setMedia(r.media);
      invalidateMedia([m.id]);
    }
  };
  const redepth = async (m: MediaItem) => {
    const r = await fetch(`/api/media/${m.id}/depth`, { method: 'POST' }),
      j = (await r.json()) as MediaReply;
    setStatus(r.ok ? `Making the AI depth for ${m.label} again…` : `Could not restart: ${j.error || r.statusText}`);
  };
  return (
    <div
      onDragOver={e => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={e => {
        e.preventDefault();
        setOver(false);
        upload([...e.dataTransfer.files]);
      }}
    >
      <div className={'drop' + (over ? ' over' : '')}>
        {busy || (
          <>
            Drop photos or videos here
            <br />
            <button className="pill" style={{ marginTop: 8 }} onClick={() => file.current?.click()}>
              <Icon d={I.plus} size={12} style={{ display: 'inline', verticalAlign: -2 }} /> Import…
            </button>
          </>
        )}
        <input
          ref={file}
          type="file"
          multiple
          accept="image/*,video/*"
          hidden
          onChange={e => {
            upload([...(e.target.files ?? [])]);
            e.target.value = '';
          }}
        />
      </div>
      <div className="lib-grid">
        {media.map(m => {
          const st = jobs[m.id];
          return (
            <div
              key={m.id}
              className="tile"
              draggable
              onDragStart={e => e.dataTransfer.setData('text/x-subject', m.id)}
              onClick={() => assign(m.id)}
              onDoubleClick={() => rename(m)}
              onContextMenu={e => {
                e.preventDefault();
                remove(m);
              }}
              title={`${m.label}\nClick: put on screen in the selected clip · drag onto a clip · double-click: rename · right-click: remove`}
            >
              {m.type === 'photo' ? (
                <img src={'/' + m.src} alt="" loading="lazy" />
              ) : (
                <video src={'/' + m.src + '#t=1'} muted preload="metadata" />
              )}
              <span
                className={'badge' + (st && st !== 'ready' ? ' warn' : '') + (st === 'error' ? ' retry' : '')}
                title={
                  st === 'error'
                    ? 'Making the AI depth failed — click to try again'
                    : m.type === 'video'
                      ? m.rgbd
                        ? 'Has AI depth (RGB-D): particles get real 3D relief'
                        : 'No AI depth yet: relief comes from brightness'
                      : undefined
                }
                onClick={
                  st === 'error'
                    ? e => {
                        e.stopPropagation();
                        void redepth(m);
                      }
                    : undefined
                }
              >
                {badgeText(m, st)}
              </span>
              <div className="cap">{m.label}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
function Elements() {
  const assign = useAssign();
  return (
    <div className="list">
      {Object.entries(ELEMENTS).map(([k, v]) => (
        <div
          key={k}
          className="li"
          draggable
          onDragStart={e => e.dataTransfer.setData('text/x-subject', k)}
          onClick={() => assign(k)}
          title="Click: put on screen in the selected clip · or drag onto a clip"
        >
          <div className="sw">
            <Icon d={k === 'nebula' ? I.sparkle : I.shape} size={14} />
          </div>
          <div>
            <div className="nm">{v}</div>
            <div className="ds">
              {k === 'nebula'
                ? 'Free-floating dust'
                : k === 'combo'
                  ? 'Logo with the Chicago photo inside'
                  : 'Particles form the shape'}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
function Emitters() {
  const add = useStudio(s => s.addEmitter);
  return (
    <div className="list">
      <p className="help" style={{ padding: '4px 8px' }}>
        Particle layers in the style of Trapcode Particular. Added at the playhead; adjust them in the Inspector and
        move them on the timeline.
      </p>
      {(Object.entries(EMITTER_PRESET_LABELS) as [EmitterPreset, string][]).map(([k, v]) => (
        <div key={k} className="li" onClick={() => add(k, playState().t)}>
          <div className="sw">
            <Icon d={I.sparkle} size={14} />
          </div>
          <div>
            <div className="nm">{v}</div>
            <div className="ds">{EMDESC[k]}</div>
          </div>
        </div>
      ))}
    </div>
  );
}
