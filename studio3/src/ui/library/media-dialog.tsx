import { Dialog } from '@base-ui/react/dialog';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { countClipsUsing, otherUsesQuery, type MediaUse } from '../../app/media-uses.ts';
import type { MediaItem } from '../../model/types.ts';
import { removeMedia, renameMedia } from '../../server/media.ts';
import { studio, useProject } from '../../store.ts';
import { errMsg } from '../../util.ts';

export type MediaAsk = { kind: 'rename'; item: MediaItem } | { kind: 'remove'; items: MediaItem[] };

export function MediaDialog({ ask, onClose }: { ask: MediaAsk; onClose: () => void }) {
  return ask.kind === 'rename' ? (
    <RenameMedia item={ask.item} onClose={onClose} />
  ) : (
    <RemoveMedia items={ask.items} onClose={onClose} />
  );
}

function RenameMedia({ item, onClose }: { item: MediaItem; onClose: () => void }) {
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

function RemoveMedia({ items, onClose }: { items: MediaItem[]; onClose: () => void }) {
  const ids = items.map(item => item.id);
  const what = items.length === 1 ? items[0].label : `${items.length} pictures and videos`;
  const remove = useMutation({
    mutationFn: () => removeMedia(ids),
    onSuccess: () => {
      studio().setStatus(`Removed ${what}. The files are in assets/media/_removed.`);
      onClose();
    },
    meta: {
      doing: `Removing ${what}…`,
      failed: items.length === 1 ? `${what} was not removed` : 'Not everything was removed',
    },
  });
  return (
    <Dialog.Root open onOpenChange={onClose}>
      <Dialog.Portal>
        <Dialog.Backdrop className="scrim" />
        <Dialog.Popup className="sheet">
          <Dialog.Title className="sheet-title">Remove {items.length === 1 ? `“${what}”` : what}?</Dialog.Title>
          <Dialog.Description className="sheet-desc">
            The files move to assets/media/_removed, so nothing is lost.
          </Dialog.Description>
          <MediaUses mediaIds={ids} />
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

function MediaUses({ mediaIds }: { mediaIds: string[] }) {
  const project = useProject(p => p);
  const { meta } = project;
  const others = useQuery(otherUsesQuery(mediaIds, meta.id));
  const here: MediaUse = {
    projectId: meta.id,
    name: `${meta.name} (open now)`,
    clipCount: countClipsUsing(project, mediaIds),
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
      {others.isSuccess && !uses.length && <p>No project uses {mediaIds.length === 1 ? 'it' : 'them'}.</p>}
      {others.isPending && <p>Checking your other projects…</p>}
      {others.isError && (
        <p className="media-uses-failed">Could not check your other projects ({errMsg(others.error)}).</p>
      )}
    </div>
  );
}
