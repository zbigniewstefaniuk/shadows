/* Confirm dialog for renaming or removing a library media item. */
import { useState } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { useProject } from '../../store.ts';
import type { MediaItem } from '../../model/types.ts';

export interface MediaAsk {
  kind: 'rename' | 'remove';
  m: MediaItem;
}

/* rename / remove, asked in the studio's own dialog */
export function MediaDialog({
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
  const usedBy = useProject(p => p.clips.filter(c => c.subject === m.id).length);
  const submit = async () => {
    setBusy(true);
    if (kind === 'rename') {
      const trimmed = label.trim();
      if (trimmed && trimmed !== m.label) await onRename(m, trimmed);
    } else await onRemove(m);
    onClose();
  };
  return (
    <Dialog.Root
      open
      onOpenChange={open => {
        if (!open && !busy) onClose();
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
                  usedBy
                    ? ` ${usedBy} clip${usedBy > 1 ? 's' : ''} using it will show the particle nebula instead.`
                    : ''
                }`}
          </Dialog.Description>
          {kind === 'rename' && (
            <input
              className="num"
              autoFocus
              value={label}
              onChange={e => setLabel(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') void submit();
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
              onClick={() => void submit()}
            >
              {kind === 'rename' ? 'Rename' : busy ? 'Removing…' : 'Remove'}
            </button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
