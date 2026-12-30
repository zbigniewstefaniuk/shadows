import { Dialog } from '@base-ui/react/dialog';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useState } from 'react';
import { reopenProject } from '../app/open-project.ts';
import { VERSION_ROW_HEIGHT } from '../constants.ts';
import { queryClient } from '../server/client.ts';
import { keepVersion, restoreVersion, versionsQuery, type ProjectVersion } from '../server/projects.ts';
import { useProject } from '../store.ts';
import { flushSave } from '../store/persistence.ts';
import { errMsg } from '../util.ts';
import { savedAt } from './dates.ts';

export function VersionsDialog({ projectId }: { projectId: string }) {
  const name = useProject(p => p.meta.name);
  const navigate = useNavigate();
  const [label, setLabel] = useState('');
  const { data: versions, error } = useQuery(versionsQuery(projectId));
  const close = () => navigate({ to: '/projects/$projectId', params: { projectId }, replace: true });

  const keep = useMutation({
    mutationFn: async () => {
      await flushSave();
      return keepVersion(projectId, label.trim());
    },
    onSuccess: list => {
      queryClient.setQueryData(versionsQuery(projectId).queryKey, list);
      setLabel('');
    },
    meta: { doing: 'Saving this version…', failed: 'This version was not saved' },
  });
  const restore = useMutation({
    mutationFn: async ({ id }: ProjectVersion) => {
      await flushSave();
      await restoreVersion(projectId, id);
      await reopenProject();
    },
    onSuccess: close,
    meta: { doing: 'Going back to that version…', failed: 'That version was not restored' },
  });
  const busy = keep.isPending || restore.isPending;

  return (
    <Dialog.Root
      open
      onOpenChange={open => {
        if (!open && !busy) void close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="scrim" />
        <Dialog.Popup className="sheet versions">
          <Dialog.Title className="sheet-title">Versions of “{name}”</Dialog.Title>
          <Dialog.Description className="sheet-desc">
            The studio keeps a copy about every 10 minutes while you work. Going back to one keeps how the project looks
            now as a version too.
          </Dialog.Description>
          <form
            className="versions-new"
            onSubmit={e => {
              e.preventDefault();
              keep.mutate();
            }}
          >
            <input
              className="num home-text"
              autoFocus
              placeholder="Name this moment, e.g. Before the new drop"
              value={label}
              onChange={e => setLabel(e.target.value)}
            />
            <button type="submit" className="tb prominent" disabled={busy || !label.trim()}>
              Save version
            </button>
          </form>
          {error && <p className="home-status err">{errMsg(error)}</p>}
          {versions && versions.length > 0 && (
            <VersionList versions={versions} busy={busy} onRestore={version => restore.mutate(version)} />
          )}
          {versions?.length === 0 && (
            <p className="versions-empty">No versions yet. The first one is made with your next change.</p>
          )}
          <div className="actions">
            <Dialog.Close className="tb" disabled={busy}>
              Close
            </Dialog.Close>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

interface VersionListProps {
  versions: ProjectVersion[];
  busy: boolean;
  onRestore: (version: ProjectVersion) => void;
}

function VersionList({ versions, busy, onRestore }: VersionListProps) {
  'use no memo';
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  // oxlint-disable-next-line react/incompatible-library
  const rows = useVirtualizer({
    count: versions.length,
    getScrollElement: () => scroller,
    estimateSize: () => VERSION_ROW_HEIGHT,
  });
  return (
    <div ref={setScroller} className="versions-list">
      <ul className="versions-rows" style={{ height: rows.getTotalSize() }}>
        {rows.getVirtualItems().map(({ index, start, size }) => {
          const version = versions[index];
          return (
            <li key={version.id} className="versions-row" style={{ height: size, translate: `0 ${start}px` }}>
              <span className={'versions-name' + (version.label ? '' : ' auto')}>
                {version.label || 'Automatic copy'}
              </span>
              <span className="versions-facts">
                {savedAt(version.saved)} · {version.clips} clips
              </span>
              <button className="tb" disabled={busy} onClick={() => onRestore(version)}>
                Restore
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
