import { Dialog } from '@base-ui/react/dialog';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { clipsUsing, otherUsesQuery, type MediaUse } from '../../app/mediaUses.ts';
import type { MediaItem } from '../../model/types.ts';
import { removeMedia, renameMedia } from '../../server/media.ts';
import { studio, useProject } from '../../store.ts';
import { errMsg } from '../../util.ts';

export interface MediaAsk {
  kind: 'rename' | 'remove';
  m: MediaItem;
}

interface AskProps {
  item: MediaItem;
  onClose: () => void;
}

export function MediaDialog({ ask, onClose }: { ask: MediaAsk; onClose: () => void }) {
  return ask.kind === 'rename' ? (
    <RenameMedia item={ask.m} onClose={onClose} />
  ) : (
    <RemoveMedia item={ask.m} onClose={onClose} />
  );
}

function RenameMedia({ item, onClose }: AskProps) {
  const [label, setLabel] = useState(item.label);
  const rename = useMutation({
    mutationFn: (next: string) => renameMedia(item.id, next),
    onSuccess: onClose,
    meta: { doing: 'Renaming…', failed: `${item.label} was not renamed` },
  });
  return (
    <Dialog.Root open onOpenChange={onClose}>
      <Dialog.Portal>
        <Dialog.Backdrop className="scrim" />
        <Dialog.Popup className="sheet">
          <Dialog.Title className="sheet-title">Rename</Dialog.Title>
          <Dialog.Description className="sheet-desc">
            The name shown in the library and on the timeline.
          </Dialog.Description>
          <form
            onSubmit={e => {
              e.preventDefault();
              rename.mutate(label.trim());
            }}
          >
            <input
              className="num home-text"
              aria-label="Name"
              autoFocus
              value={label}
              onChange={e => setLabel(e.target.value)}
            />
            <div className="actions">
              <Dialog.Close className="tb">Cancel</Dialog.Close>
              <button type="submit" className="tb prominent" disabled={rename.isPending || !label.trim()}>
                Rename
              </button>
            </div>
          </form>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function RemoveMedia({ item, onClose }: AskProps) {
  const remove = useMutation({
    mutationFn: () => removeMedia(item.id),
    onSuccess: () => {
      studio().setStatus(`Removed ${item.label}. Its files are in assets/media/_removed.`);
      onClose();
    },
    meta: { doing: `Removing ${item.label}…`, failed: `${item.label} was not removed` },
  });
  return (
    <Dialog.Root open onOpenChange={onClose}>
      <Dialog.Portal>
        <Dialog.Backdrop className="scrim" />
        <Dialog.Popup className="sheet">
          <Dialog.Title className="sheet-title">Remove “{item.label}”?</Dialog.Title>
          <Dialog.Description className="sheet-desc">
            Its files move to assets/media/_removed, so nothing is lost.
          </Dialog.Description>
          <MediaUses mediaId={item.id} />
          <div className="actions">
            <Dialog.Close className="tb">Cancel</Dialog.Close>
            <button className="tb prominent danger" disabled={remove.isPending} onClick={() => remove.mutate()}>
              {remove.isPending ? 'Removing…' : 'Remove'}
            </button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function MediaUses({ mediaId }: { mediaId: string }) {
  const { meta, clips } = useProject(p => p);
  const others = useQuery(otherUsesQuery(mediaId, meta.id));
  const here: MediaUse = {
    projectId: meta.id,
    name: `${meta.name} (open now)`,
    clipCount: clipsUsing(clips, mediaId),
  };
  const uses = [here, ...(others.data ?? [])].filter(use => use.clipCount > 0);
  return (
    <div className="media-uses">
      {uses.length > 0 && (
        <>
          <p>These clips will be marked as missing and show the particle nebula until you pick another picture:</p>
          <ul>
            {uses.map(use => (
              <li key={use.projectId}>
                <b>{use.name}</b> · {use.clipCount} {use.clipCount > 1 ? 'clips' : 'clip'}
              </li>
            ))}
          </ul>
        </>
      )}
      {others.isSuccess && !uses.length && <p>No project uses it.</p>}
      {others.isPending && <p>Checking your other projects…</p>}
      {others.isError && (
        <p className="media-uses-failed">Could not check your other projects ({errMsg(others.error)}).</p>
      )}
    </div>
  );
}
