import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { clipNumber, laneOf } from '../../model/layers.ts';
import { pictureIn, placesOf, PLACE_LABELS, withoutPicture } from '../../model/picture-places.ts';
import type { Clip, MediaItem } from '../../model/types.ts';
import { useMedia } from '../../server/media.ts';
import { studio, useProject, useStudio } from '../../store.ts';
import { Icon, icons } from '../controls/icons.tsx';
import { MediaKindSwitch, MediaOrderPopup, MediaSearch } from '../media/media-filters.tsx';
import { MediaShelves } from '../media/media-shelves.tsx';
import { MediaThumb } from '../media/media-thumb.tsx';
import { isSceneSlot, putPicture, typesFor, usePictureTarget, type PictureTarget } from '../media/picture-target.ts';
import { useMediaShelves, useMediaUses } from '../media/use-media-shelves.ts';
import { ResizeHandle } from '../timeline/resize-handle.tsx';
import { isTileMove, neighbourTile } from './neighbour-tile.ts';
import { PicturePane } from './picture-pane.tsx';

interface Look {
  holderId: string;
  mediaId: string;
  second: number | null;
}

const close = () => studio().setView({ picking: null });
const isTyping = (key: string) => key.length === 1 && key !== ' ';
const tileId = (mediaId: string) => `picture-${mediaId}`;

export function PictureBrowser() {
  const target = usePictureTarget();
  const media = useMedia();
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [look, setLook] = useState<Look | null>(null);
  const types = typesFor(target);
  const uses = useMediaUses();
  const [usesOnOpening] = useState(uses);
  const shelves = useMediaShelves({ query, types, uses: usesOnOpening });
  const { holder, place } = target;
  const current = place ? pictureIn(holder, place) : undefined;
  const isLooking = look?.holderId === holder.id;
  const shown = media.find(({ id }) => id === (isLooking ? look.mediaId : current)) ?? shelves.at(0)?.items.at(0);
  const lookAt = (mediaId: string, second: number | null = null) => setLook({ holderId: holder.id, mediaId, second });

  useEffect(() => listRef.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    if (current) document.getElementById(tileId(current))?.scrollIntoView({ block: 'nearest' });
  }, [current]);

  const removable = place && isSceneSlot(place) && current ? place : null;
  const removePicture = () => {
    if (removable) studio().setClip(holder.id, withoutPicture(holder, removable));
  };

  const pressKeyInList = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) return;
    if (isTyping(e.key)) {
      searchRef.current?.focus();
      e.stopPropagation();
      return;
    }
    if (e.key === 'Enter' && shown) putPicture(target, shown.id);
    else if (e.key === 'Delete' || e.key === 'Backspace') removePicture();
    else if (isTileMove(e.key)) {
      const next = neighbourTile({ list: e.currentTarget, from: shown?.id, key: e.key });
      next?.scrollIntoView({ block: 'nearest' });
      if (next?.dataset.media) lookAt(next.dataset.media);
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const pressKeyInSearch = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape' && !query) close();
    if (e.key !== 'Enter' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const first = shelves.at(0)?.items.at(0);
    if (first) lookAt(first.id);
    listRef.current?.focus();
  };

  return (
    <div className="picture-browser">
      <ResizeHandle />
      <div className="picture-browser-bar">
        <MediaSearch ref={searchRef} query={query} onChange={setQuery} onKeyDown={pressKeyInSearch} />
        {types.length > 1 && <MediaKindSwitch />}
        <MediaOrderPopup />
        <div className="spacer" />
        <ClipSteps target={target} />
        <div className="spacer" />
        {removable && (
          <button className="tb" onClick={removePicture}>
            No picture
          </button>
        )}
        <button className="tb prominent" onClick={close}>
          Done
        </button>
      </div>
      <div
        ref={listRef}
        className="picture-list"
        role="listbox"
        aria-label="Pictures"
        aria-activedescendant={shown && tileId(shown.id)}
        tabIndex={0}
        onKeyDown={pressKeyInList}
      >
        <MediaShelves
          shelves={shelves}
          query={query}
          renderTile={item => (
            <PictureTile
              key={item.id}
              item={item}
              useCount={uses.get(item.id)?.length ?? 0}
              state={item.id === current ? 'now' : item.id === shown?.id ? 'looked' : 'resting'}
              onLook={second => lookAt(item.id, second)}
              onPick={() => putPicture(target, item.id)}
            />
          )}
        />
      </div>
      {shown && (
        <PicturePane
          key={shown.id}
          item={shown}
          second={isLooking ? look.second : null}
          clips={uses.get(shown.id) ?? []}
        />
      )}
    </div>
  );
}

interface PictureTileProps {
  item: MediaItem;
  useCount: number;
  state: 'resting' | 'looked' | 'now';
  onLook: (second: number) => void;
  onPick: () => void;
}

function PictureTile({ item, useCount, state, onLook, onPick }: PictureTileProps) {
  return (
    <div
      id={tileId(item.id)}
      className={`tile ${state}`}
      role="option"
      aria-selected={state === 'now'}
      data-media={item.id}
      title={item.label}
      onClick={onPick}
      onDoubleClick={close}
    >
      <MediaThumb item={item} onSkim={onLook} />
      <div className="cap">
        <b>{item.label}</b>
        {useCount > 0 && <small>×{useCount}</small>}
      </div>
    </div>
  );
}

function ClipSteps({ target }: { target: PictureTarget }) {
  const project = useProject(p => p);
  const picking = useStudio(s => s.view.picking);
  const { kind, holder, place } = target;
  if (kind === 'emitter') return <b>Picture for {holder.name}</b>;
  const number = clipNumber(project, holder.id);
  const hasPlace = (clip: Clip) => picking !== null && placesOf(clip).includes(picking);
  const lane = laneOf(project, holder.id);
  const index = lane.findIndex(({ id }) => id === holder.id);
  const before = lane.slice(0, index).findLast(hasPlace);
  const after = lane.slice(index + 1).find(hasPlace);
  const step = (id: string | undefined) => id && studio().select('clip', id);
  return (
    <div className="clip-steps" onMouseDown={e => e.preventDefault()}>
      <button className="tb" disabled={!before} aria-label="Previous clip" onClick={() => step(before?.id)}>
        <Icon d={icons.chev} style={{ rotate: '90deg' }} />
      </button>
      <b>{place ? `${PLACE_LABELS[place]} for clip ${number}` : `Clip ${number} shows no picture`}</b>
      <button className="tb" disabled={!after} aria-label="Next clip" onClick={() => step(after?.id)}>
        <Icon d={icons.chev} style={{ rotate: '-90deg' }} />
      </button>
    </div>
  );
}
