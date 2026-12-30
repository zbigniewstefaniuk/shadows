import { useState, useRef } from 'react';
import { currentProject, playState, studio, useStudio } from '../../store.ts';
import { Icon, icons } from '../controls/icons.tsx';
import { ContextMenu, type MenuEntry } from '../controls/ContextMenu.tsx';
import type { MediaItem } from '../../model/types.ts';
import { acceptOf, importFiles } from '../../app/importFiles.ts';
import { MediaDialog, type MediaAsk } from './MediaDialog.tsx';
import { MediaTile } from './MediaTile.tsx';
import { useAssign } from './useAssign.ts';

interface MediaReply {
  media?: MediaItem[];
  error?: string;
}
import { SERVER } from '../../constants.ts';
import { spotAt } from '../../model/arrange.ts';
import { tBar } from '../../model/song.ts';

export function MediaTab() {
  const media = useStudio(s => s.media);
  const jobs = useStudio(s => s.jobs);
  const setMedia = useStudio(s => s.setMedia);
  const setStatus = useStudio(s => s.setStatus);
  const assign = useAssign();
  const importing = useStudio(s => s.importing);
  const fileInput = useRef<HTMLInputElement>(null);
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
    setStatus(`Removed ${m.label}. Its files are in assets/media/_removed.`);
  };
  const remakeDepth = async (m: MediaItem) => {
    const res = await fetch(`${SERVER.media}/${m.id}/depth`, { method: 'POST' });
    const reply = (await res.json()) as MediaReply;
    setStatus(
      res.ok ? `Making the AI depth for ${m.label} again…` : `Could not restart: ${reply.error || res.statusText}`,
    );
  };
  const insertAtPlayhead = (m: MediaItem) => {
    const spot = spotAt(currentProject().clips, tBar(playState().t), studio().view.snap);
    studio().insertPicture(m.id, spot);
  };
  const tileMenu = (m: MediaItem): MenuEntry[] => [
    { label: 'Put on screen in the selected clip', onClick: () => assign(m.id) },
    { label: 'Insert as a new clip at the playhead', onClick: () => insertAtPlayhead(m) },
    { label: 'Rename…', shortcut: 'Double-click the name', onClick: () => setAsk({ kind: 'rename', m }) },
    {
      label: m.type === 'video' ? 'Make AI depth (RGB-D) again' : 'Make AI depth again',
      disabled: jobs[m.id] === 'queued' || jobs[m.id] === 'running',
      onClick: () => void remakeDepth(m),
    },
    '-',
    { label: 'Remove from library…', danger: true, onClick: () => setAsk({ kind: 'remove', m }) },
  ];
  return (
    <div>
      <div className="drop">
        {importing.state === 'working' ? (
          `Importing ${importing.fileName}…`
        ) : (
          <>
            Drop photos or videos here
            <br />
            <small className="drop-hint">
              Then click one to use it in the selected clip, or drag it onto any clip. Drop it at a clip’s edge to add a
              new clip.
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
          accept={acceptOf('photo', 'video')}
          hidden
          onChange={e => {
            const files = [...(e.target.files ?? [])];
            e.target.value = '';
            void importFiles(files);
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
