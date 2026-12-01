import { useState, useRef } from 'react';
import { useStudio, studio, currentProject } from '../../store.ts';
import { Icon, icons } from '../controls/icons.tsx';
import { ContextMenu, type MenuEntry } from '../controls/ContextMenu.tsx';
import { invalidateMedia } from '../../runtime.ts';
import type { MediaItem } from '../../model/types.ts';
import { importFiles, type MediaReply } from './mediaImport.ts';
import { MediaDialog, type MediaAsk } from './MediaDialog.tsx';
import { MediaTile } from './MediaTile.tsx';
import { useAssign } from './useAssign.ts';
import { NEBULA_SUBJECT, SERVER } from '../../constants.ts';
import { usesMedia } from '../../model/elements.ts';

export function MediaTab() {
  const media = useStudio(s => s.media);
  const jobs = useStudio(s => s.jobs);
  const setMedia = useStudio(s => s.setMedia);
  const setStatus = useStudio(s => s.setStatus);
  const assign = useAssign();
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const upload = (files: File[]) => importFiles(files, { setBusy, setMedia, setStatus });
  const [menu, setMenu] = useState<{ x: number; y: number; m: MediaItem } | null>(null);
  const [ask, setAsk] = useState<MediaAsk | null>(null);
  const rename = async (m: MediaItem, label: string) => {
    const res = await fetch(`${SERVER.media}/${m.id}`, { method: 'PATCH', body: JSON.stringify({ label }) });
    const reply = (await res.json()) as MediaReply;
    if (res.ok && reply.media) setMedia(reply.media);
    else setStatus(`Could not rename ${m.label}: ${reply.error || res.statusText}`);
  };
  const remove = async (m: MediaItem) => {
    const res = await fetch(`${SERVER.media}/${m.id}`, { method: 'DELETE' });
    const reply = (await res.json()) as MediaReply;
    if (!res.ok || !reply.media) {
      setStatus(`Could not remove ${m.label}: ${reply.error || res.statusText}`);
      return;
    }
    setMedia(reply.media);
    const used = currentProject().clips.some(c => usesMedia(c.subject, m.id));
    if (used)
      studio().edit(p => {
        for (const c of p.clips) if (usesMedia(c.subject, m.id)) c.subject = NEBULA_SUBJECT;
      });
    invalidateMedia([m.id]);
    setStatus(
      `Removed ${m.label}${used ? ' — the clips that showed it now show the particle nebula' : ''}. Its files are in assets/media/_removed.`,
    );
  };
  const remakeDepth = async (m: MediaItem) => {
    const res = await fetch(`${SERVER.media}/${m.id}/depth`, { method: 'POST' });
    const reply = (await res.json()) as MediaReply;
    setStatus(
      res.ok ? `Making the AI depth for ${m.label} again…` : `Could not restart: ${reply.error || res.statusText}`,
    );
  };
  const tileMenu = (m: MediaItem): MenuEntry[] => [
    { label: 'Put on screen in the selected clip', onClick: () => assign(m.id) },
    { label: 'Rename…', shortcut: 'Double-click', onClick: () => setAsk({ kind: 'rename', m }) },
    {
      label: m.type === 'video' ? 'Make AI depth (RGB-D) again' : 'Make AI depth again',
      disabled: jobs[m.id] === 'queued' || jobs[m.id] === 'running',
      onClick: () => void remakeDepth(m),
    },
    '-',
    { label: 'Remove from library…', danger: true, onClick: () => setAsk({ kind: 'remove', m }) },
  ];
  return (
    <div
      onDragOver={e => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setDragOver(true);
        }
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={e => {
        e.preventDefault();
        setDragOver(false);
        upload([...e.dataTransfer.files]);
      }}
    >
      <div className={'drop' + (dragOver ? ' over' : '')}>
        {busy || (
          <>
            Drop photos or videos here
            <br />
            <small className="drop-hint">
              Then click one to use it in the selected clip, or drag it onto any clip.
            </small>
            <br />
            <button className="pill" style={{ marginTop: 8 }} onClick={() => fileInput.current?.click()}>
              <Icon d={icons.plus} size={12} style={{ display: 'inline', verticalAlign: -2 }} /> Import…
            </button>
          </>
        )}
        <input
          ref={fileInput}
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
        {media.map(m => (
          <MediaTile
            key={m.id}
            item={m}
            job={jobs[m.id]}
            onAssign={() => assign(m.id)}
            onRename={() => setAsk({ kind: 'rename', m })}
            onMenu={(x, y) => setMenu({ x, y, m })}
            onRetryDepth={() => void remakeDepth(m)}
          />
        ))}
      </div>
      {menu && <ContextMenu x={menu.x} y={menu.y} items={tileMenu(menu.m)} onClose={() => setMenu(null)} />}
      {ask && <MediaDialog ask={ask} onClose={() => setAsk(null)} onRename={rename} onRemove={remove} />}
    </div>
  );
}
