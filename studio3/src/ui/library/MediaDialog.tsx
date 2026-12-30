import { useEffect, useState } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { useProject, useStudio } from '../../store.ts';
import type { MediaItem } from '../../model/types.ts';
import { clipsUsing, otherProjectsUsing, type MediaUse } from '../../app/mediaUses.ts';
import { errMsg } from '../../util.ts';

export interface MediaAsk {
  kind: 'rename' | 'remove';
  m: MediaItem;
}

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
  const [label, setLabel] = useState(m.label);
  const [busy, setBusy] = useState(false);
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
              : 'Its files move to assets/media/_removed, so nothing is lost.'}
          </Dialog.Description>
          {kind === 'rename' ? (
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
          ) : (
            <MediaUses mediaId={m.id} />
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

function MediaUses({ mediaId }: { mediaId: string }) {
  const current = useProject(p => p);
  const media = useStudio(s => s.media);
  const [others, setOthers] = useState<MediaUse[] | null>(null);
  const [failure, setFailure] = useState('');
  const { id: openId, name } = current.meta;
  useEffect(() => {
    let cancelled = false;
    otherProjectsUsing(mediaId, openId, media).then(
      uses => {
        if (!cancelled) setOthers(uses);
      },
      (e: unknown) => {
        if (!cancelled) setFailure(errMsg(e));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [mediaId, openId, media]);
  const here: MediaUse = {
    projectId: openId,
    name: `${name} (open now)`,
    clipCount: clipsUsing(current.clips, mediaId),
  };
  const uses = [here, ...(others ?? [])].filter(use => use.clipCount > 0);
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
      {others?.length === 0 && !uses.length && <p>No project uses it.</p>}
      {!others && !failure && <p>Checking your other projects…</p>}
      {failure && <p className="media-uses-failed">Could not check your other projects ({failure}).</p>}
    </div>
  );
}
