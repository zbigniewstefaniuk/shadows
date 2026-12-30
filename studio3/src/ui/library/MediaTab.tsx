import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, useRef } from 'react';
import { spotAt } from '../../model/arrange.ts';
import { tBar } from '../../model/song.ts';
import { jobsQuery, remakeDepth, useMedia } from '../../server/media.ts';
import { currentProject, playState, studio, useStudio } from '../../store.ts';
import { Icon, icons } from '../controls/icons.tsx';
import { ContextMenu, type MenuEntry } from '../controls/ContextMenu.tsx';
import type { MediaItem } from '../../model/types.ts';
import { acceptOf, importFiles } from '../../app/importFiles.ts';
import { MediaDialog, type MediaAsk } from './MediaDialog.tsx';
import { MediaTile } from './MediaTile.tsx';
import { useAssign } from './useAssign.ts';

export function MediaTab() {
  const media = useMedia();
  const { data: jobs } = useQuery(jobsQuery);
  const assign = useAssign();
  const importing = useStudio(s => s.importing);
  const fileInput = useRef<HTMLInputElement>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; m: MediaItem } | null>(null);
  const [ask, setAsk] = useState<MediaAsk | null>(null);
  const depth = useMutation({
    mutationFn: ({ id }: MediaItem) => remakeDepth(id),
    onSuccess: (_reply, { label }) => studio().setStatus(`Making the AI depth for ${label} again…`),
    meta: { doing: 'Starting the AI depth…', failed: 'The AI depth was not started' },
  });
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
      disabled: jobs?.[m.id] === 'queued' || jobs?.[m.id] === 'running',
      onClick: () => depth.mutate(m),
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
            job={jobs?.[m.id]}
            onAssign={() => assign(m.id)}
            onRename={() => setAsk({ kind: 'rename', m })}
            onMenu={(x, y) => setMenu({ x, y, m })}
            onRetryDepth={() => depth.mutate(m)}
          />
        ))}
      </div>
      {menu && <ContextMenu x={menu.x} y={menu.y} items={tileMenu(menu.m)} onClose={() => setMenu(null)} />}
      {ask && <MediaDialog ask={ask} onClose={() => setAsk(null)} />}
    </div>
  );
}
