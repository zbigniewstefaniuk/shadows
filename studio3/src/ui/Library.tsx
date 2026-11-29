import { useState, useRef } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { useStudio, playState, useProject, studio, currentProject } from '../store.ts';
import { Segmented, Icon, I, ContextMenu, type MenuEntry } from './controls.tsx';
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
  /* tile actions live in a menu (⋯ or right-click) and the studio's own dialogs: embedded browsers
     (like the app's browser pane) silently block window.prompt / window.confirm */
  const [menu, setMenu] = useState<{ x: number; y: number; m: MediaItem } | null>(null),
    [ask, setAsk] = useState<MediaAsk | null>(null);
  const rename = async (m: MediaItem, label: string) => {
    const r = await fetch('/api/media/' + m.id, { method: 'PATCH', body: JSON.stringify({ label }) }),
      j = (await r.json()) as MediaReply;
    if (r.ok && j.media) setMedia(j.media);
    else setStatus(`Could not rename ${m.label}: ${j.error || r.statusText}`);
  };
  const remove = async (m: MediaItem) => {
    const r = await fetch('/api/media/' + m.id, { method: 'DELETE' }),
      j = (await r.json()) as MediaReply;
    if (!r.ok || !j.media) {
      setStatus(`Could not remove ${m.label}: ${j.error || r.statusText}`);
      return;
    }
    setMedia(j.media);
    // clips that showed it fall back to the particle nebula instead of pointing at a missing file
    const used = currentProject().clips.some(c => c.subject === m.id);
    if (used)
      studio().edit(p => {
        for (const c of p.clips) if (c.subject === m.id) c.subject = 'nebula';
      });
    invalidateMedia([m.id]);
    setStatus(
      `Removed ${m.label}${used ? ' — the clips that showed it now show the particle nebula' : ''}. Its files are in assets/media/_removed.`,
    );
  };
  const redepth = async (m: MediaItem) => {
    const r = await fetch(`/api/media/${m.id}/depth`, { method: 'POST' }),
      j = (await r.json()) as MediaReply;
    setStatus(r.ok ? `Making the AI depth for ${m.label} again…` : `Could not restart: ${j.error || r.statusText}`);
  };
  const tileMenu = (m: MediaItem): MenuEntry[] => [
    { label: 'Put on screen in the selected clip', onClick: () => assign(m.id) },
    { label: 'Rename…', shortcut: 'Double-click', onClick: () => setAsk({ kind: 'rename', m }) },
    {
      label: m.type === 'video' ? 'Make AI depth (RGB-D) again' : 'Make AI depth again',
      disabled: jobs[m.id] === 'queued' || jobs[m.id] === 'running',
      onClick: () => void redepth(m),
    },
    '-',
    { label: 'Remove from library…', danger: true, onClick: () => setAsk({ kind: 'remove', m }) },
  ];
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
              onDoubleClick={() => setAsk({ kind: 'rename', m })}
              onContextMenu={e => {
                e.preventDefault();
                setMenu({ x: e.clientX, y: e.clientY, m });
              }}
              title={`${m.label}\nClick: put on screen in the selected clip · drag onto a clip · ⋯ or right-click: rename, remove`}
            >
              <button
                className="tile-more"
                title="Rename, make the AI depth again, remove…"
                onClick={e => {
                  e.stopPropagation();
                  const r = e.currentTarget.getBoundingClientRect();
                  setMenu({ x: r.left, y: r.bottom + 2, m });
                }}
                onDoubleClick={e => e.stopPropagation()}
              >
                ⋯
              </button>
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
      {menu && <ContextMenu x={menu.x} y={menu.y} items={tileMenu(menu.m)} onClose={() => setMenu(null)} />}
      {ask && <MediaDialog ask={ask} onClose={() => setAsk(null)} onRename={rename} onRemove={remove} />}
    </div>
  );
}
interface MediaAsk {
  kind: 'rename' | 'remove';
  m: MediaItem;
}
/* rename / remove, asked in the studio's own dialog */
function MediaDialog({
  ask,
  onClose,
  onRename,
  onRemove,
}: {
  ask: MediaAsk;
  onClose: () => void;
  onRename: (m: MediaItem, label: string) => Promise<void>;
  onRemove: (m: MediaItem) => Promise<void>;
}) {
  const { kind, m } = ask;
  const [label, setLabel] = useState(m.label),
    [busy, setBusy] = useState(false);
  const used = useProject(p => p.clips.filter(c => c.subject === m.id).length);
  const ok = async () => {
    setBusy(true);
    if (kind === 'rename') {
      const l = label.trim();
      if (l && l !== m.label) await onRename(m, l);
    } else await onRemove(m);
    onClose();
  };
  return (
    <Dialog.Root
      open
      onOpenChange={o => {
        if (!o && !busy) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="scrim" />
        <Dialog.Popup className="sheet">
          <Dialog.Title className="sheet-title">{kind === 'rename' ? 'Rename' : `Remove “${m.label}”?`}</Dialog.Title>
          <Dialog.Description className="sheet-desc">
            {kind === 'rename'
              ? 'The name shown in the library and on the timeline.'
              : `Its files move to assets/media/_removed, so nothing is lost.${
                  used ? ` ${used} clip${used > 1 ? 's' : ''} using it will show the particle nebula instead.` : ''
                }`}
          </Dialog.Description>
          {kind === 'rename' && (
            <input
              className="num"
              autoFocus
              value={label}
              onChange={e => setLabel(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') void ok();
              }}
              style={{ width: '100%', textAlign: 'left', fontFamily: 'var(--font)' }}
            />
          )}
          <div className="actions">
            <button className="tb" disabled={busy} onClick={onClose}>
              Cancel
            </button>
            <button
              className={'tb prominent' + (kind === 'remove' ? ' danger' : '')}
              disabled={busy}
              onClick={() => void ok()}
            >
              {kind === 'rename' ? 'Rename' : busy ? 'Removing…' : 'Remove'}
            </button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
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
