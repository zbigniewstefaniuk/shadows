import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, type KeyboardEvent, type MouseEvent } from 'react';
import { spotAt } from '../../model/arrange.ts';
import { tBar } from '../../model/song.ts';
import { jobsQuery, remakeDepth, useMedia } from '../../server/media.ts';
import { currentProject, playState, studio, useStudio } from '../../store.ts';
import { ContextMenu, type MenuEntry } from '../controls/context-menu.tsx';
import type { MediaUses } from '../../model/media-list.ts';
import { pictureIn } from '../../model/picture-places.ts';
import type { MediaItem } from '../../model/types.ts';
import { MediaKindSwitch, MediaOrderPopup, MediaSearch } from '../media/media-filters.tsx';
import { MediaShelves } from '../media/media-shelves.tsx';
import { putPicture, usePictureTarget } from '../media/picture-target.ts';
import { useMediaShelves, useMediaUses } from '../media/use-media-shelves.ts';
import { layerDropAt } from '../timeline/clips/clip-drop.ts';
import { SelectionBox } from '../timeline/selection-box.tsx';
import { CarriedPicture } from './carried-picture.tsx';
import { ImportButton } from './import-button.tsx';
import { MediaDialog, type MediaAsk } from './media-dialog.tsx';
import { MediaFoot } from './media-foot.tsx';
import { MediaTile, type TilePick } from './media-tile.tsx';
import { TidyRow } from './tidy-row.tsx';
import { TidySheet } from './tidy-sheet.tsx';
import { useUntidyCount } from './use-untidy.ts';
import { addsToPicked, useMediaPicking } from './use-media-picking.ts';

const LIBRARY_TYPES = ['photo', 'video'] as const;

export function MediaTab() {
  const media = useMedia();
  const { data: jobs } = useQuery(jobsQuery);
  const { picked, gesture, clear, toggle, boxHandlers } = useMediaPicking();
  const target = usePictureTarget();
  const current = target.place && pictureIn(target.holder, target.place);
  const [query, setQuery] = useState('');
  const uses = useMediaUses();
  const untidyCount = useUntidyCount();
  const [onEntering, setOnEntering] = useState<{ uses: MediaUses; untidyCount: number } | null>(null);
  const shelves = useMediaShelves({ query, types: LIBRARY_TYPES, uses: onEntering?.uses ?? uses });
  const pickedItems = shelves.flatMap(({ items }) => items).filter(item => picked.includes(item.id));
  const isTidying = useStudio(s => s.view.tidying);
  const [menu, setMenu] = useState<{ x: number; y: number; m: MediaItem } | null>(null);
  const [ask, setAsk] = useState<MediaAsk | null>(null);
  const carried = gesture.kind === 'carrying' && media.find(item => item.id === gesture.mediaId);
  const depth = useMutation({
    mutationFn: ({ id }: MediaItem) => remakeDepth(id),
    onSuccess: (_reply, { label }) => studio().setStatus(`Making the AI depth for ${label} again…`),
    meta: { doing: 'Starting the AI depth…', failed: 'The AI depth was not started' },
  });
  const putOnTarget = (m: MediaItem) => {
    putPicture(target, m.id);
    studio().select(target.kind, target.holder.id);
  };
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
    { label: 'Put in the selected clip', disabled: !target.place, onClick: () => putOnTarget(m) },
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
    else putOnTarget(m);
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
      <div className="media-tools">
        <div className="media-tools-row">
          <MediaSearch query={query} onChange={setQuery} />
          <ImportButton />
        </div>
        <div className="media-tools-row">
          <MediaKindSwitch />
          <MediaOrderPopup />
        </div>
        <TidyRow count={onEntering?.untidyCount ?? untidyCount} />
      </div>
      <div
        className="media-tab"
        draggable
        tabIndex={-1}
        onClick={clickPanel}
        onKeyDown={pressKey}
        onPointerEnter={() => setOnEntering({ uses, untidyCount })}
        onPointerLeave={() => setOnEntering(null)}
        {...boxHandlers}
      >
        <MediaShelves
          shelves={shelves}
          query={query}
          renderTile={m => (
            <MediaTile
              key={m.id}
              item={m}
              job={jobs?.[m.id]}
              useCount={uses.get(m.id)?.length ?? 0}
              isCurrent={m.id === current}
              pick={pickOf(m)}
              onClick={e => clickTile(e, m)}
              onRename={() => setAsk({ kind: 'rename', item: m })}
              onMenu={(x, y) => setMenu({ x, y, m })}
              onRetryDepth={() => depth.mutate(m)}
            />
          )}
        />
        {gesture.kind === 'boxing' && <SelectionBox box={gesture.box} />}
      </div>
      {pickedItems.length > 0 ? (
        <div className="media-foot">
          <b>{pickedItems.length} selected</b>
          <button className="tb" onClick={clear}>
            Clear
          </button>
          <button className="tb prominent danger" onClick={askToRemovePicked}>
            Remove…
          </button>
        </div>
      ) : (
        <MediaFoot target={target} />
      )}
      {carried && <CarriedPicture item={carried} />}
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menuFor(menu.m)} onClose={() => setMenu(null)} />}
      {ask && <MediaDialog ask={ask} onClose={() => setAsk(null)} />}
      {isTidying && <TidySheet />}
    </>
  );
}
