import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, useRef, type KeyboardEvent, type MouseEvent } from 'react';
import { spotAt } from '../../model/arrange.ts';
import { tBar } from '../../model/song.ts';
import { jobsQuery, remakeDepth, useMedia } from '../../server/media.ts';
import { currentProject, playState, studio, useStudio } from '../../store.ts';
import { Icon, icons } from '../controls/icons.tsx';
import { ContextMenu, type MenuEntry } from '../controls/context-menu.tsx';
import type { MediaItem } from '../../model/types.ts';
import { acceptOf, importFiles } from '../../app/import-files.ts';
import { layerDropAt } from '../timeline/clips/clip-drop.ts';
import { SelectionBox } from '../timeline/selection-box.tsx';
import { CarriedPicture } from './carried-picture.tsx';
import { MediaDialog, type MediaAsk } from './media-dialog.tsx';
import { MediaTile, type TilePick } from './media-tile.tsx';
import { useAssign } from './use-assign.ts';
import { addsToPicked, useMediaPicking } from './use-media-picking.ts';

export function MediaTab() {
  const media = useMedia();
  const { data: jobs } = useQuery(jobsQuery);
  const assign = useAssign();
  const importing = useStudio(s => s.importing);
  const fileInput = useRef<HTMLInputElement>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; m: MediaItem } | null>(null);
  const [ask, setAsk] = useState<MediaAsk | null>(null);
  const { picked, gesture, clear, toggle, boxHandlers } = useMediaPicking();
  const pickedItems = media.filter(item => picked.includes(item.id));
  const carried = gesture.kind === 'carrying' && media.find(item => item.id === gesture.mediaId);
  const depth = useMutation({
    mutationFn: ({ id }: MediaItem) => remakeDepth(id),
    onSuccess: (_reply, { label }) => studio().setStatus(`Making the AI depth for ${label} again…`),
    meta: { doing: 'Starting the AI depth…', failed: 'The AI depth was not started' },
  });
  const insertAtPlayhead = (m: MediaItem) => {
    const spot = spotAt(currentProject().clips, tBar(playState().t), studio().view.snap);
    studio().insertPicture(m.id, spot);
  };
  const addAbovePlayhead = (m: MediaItem) => {
    const drop = layerDropAt(null, tBar(playState().t), m);
    if (drop.kind === 'layer') studio().addOnLayer(m.id, null, { start: drop.from, end: drop.to });
  };
  const askToRemovePicked = () => setAsk({ kind: 'remove', items: pickedItems });
  const pickedMenu: MenuEntry[] = [
    { label: 'Clear the selection', shortcut: 'Esc', onClick: clear },
    '-',
    {
      label: `Remove ${pickedItems.length} from library…`,
      shortcut: 'Delete',
      danger: true,
      onClick: askToRemovePicked,
    },
  ];
  const tileMenu = (m: MediaItem): MenuEntry[] => [
    { label: 'Put on screen in the selected clip', onClick: () => assign(m.id) },
    { label: 'Insert as a new clip at the playhead', onClick: () => insertAtPlayhead(m) },
    { label: 'Add on a new layer at the playhead', onClick: () => addAbovePlayhead(m) },
    { label: 'Rename…', shortcut: 'Double-click the name', onClick: () => setAsk({ kind: 'rename', item: m }) },
    {
      label: m.type === 'video' ? 'Make AI depth (RGB-D) again' : 'Make AI depth again',
      disabled: jobs?.[m.id] === 'queued' || jobs?.[m.id] === 'running',
      onClick: () => depth.mutate(m),
    },
    '-',
    { label: 'Remove from library…', danger: true, onClick: () => setAsk({ kind: 'remove', items: [m] }) },
  ];
  const menuFor = (m: MediaItem) => (pickedItems.length > 1 && pickedItems.includes(m) ? pickedMenu : tileMenu(m));
  const pickOf = (m: MediaItem): TilePick => {
    if (!pickedItems.length) return 'off';
    return pickedItems.includes(m) ? 'picked' : 'open';
  };
  const clickTile = (e: MouseEvent, m: MediaItem) => {
    if (pickedItems.length || addsToPicked(e)) toggle(m.id);
    else assign(m.id);
  };
  const clickPanel = (e: MouseEvent) => {
    if (e.target instanceof Element && !e.target.closest('[data-media], button')) clear();
  };
  const pressKey = (e: KeyboardEvent) => {
    if (!pickedItems.length) return;
    if (e.key === 'Delete' || e.key === 'Backspace') askToRemovePicked();
    else if (e.key === 'Escape') clear();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <>
      <div className="media-tab" draggable tabIndex={-1} onClick={clickPanel} onKeyDown={pressKey} {...boxHandlers}>
        <div className="drop">
          {importing.state === 'working' ? (
            `Importing ${importing.fileName}…`
          ) : (
            <>
              Drop photos, videos or a song here
              <br />
              <small className="drop-hint">
                Then click a picture to use it in the selected clip, or drag it onto any clip. Drop it at a clip’s edge
                to add a new clip, or on “Layers” to put it above the others. Drag across pictures here to select
                several.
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
            accept={acceptOf('photo', 'video', 'song')}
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
              pick={pickOf(m)}
              onClick={e => clickTile(e, m)}
              onRename={() => setAsk({ kind: 'rename', item: m })}
              onMenu={(x, y) => setMenu({ x, y, m })}
              onRetryDepth={() => depth.mutate(m)}
            />
          ))}
        </div>
        {gesture.kind === 'boxing' && <SelectionBox box={gesture.box} />}
        {pickedItems.length > 0 && (
          <div className="picked-bar">
            <b>{pickedItems.length} selected</b>
            <button className="tb" onClick={clear}>
              Clear
            </button>
            <button className="tb prominent danger" onClick={askToRemovePicked}>
              Remove…
            </button>
          </div>
        )}
      </div>
      {carried && <CarriedPicture item={carried} />}
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menuFor(menu.m)} onClose={() => setMenu(null)} />}
      {ask && <MediaDialog ask={ask} onClose={() => setAsk(null)} />}
    </>
  );
}
