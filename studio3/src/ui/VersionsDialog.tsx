import { useEffect, useState } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { useProject, useStudio } from '../store.ts';
import { flushSave } from '../store/persistence.ts';
import { fetchVersions, keepVersion, restoreVersion, type ProjectVersion } from '../store/projectServer.ts';
import { errMsg } from '../util.ts';
import { savedAt } from './dates.ts';

type Work = { state: 'loading' } | { state: 'idle' } | { state: 'working' } | { state: 'failed'; reason: string };

export function VersionsDialog() {
  const { id, name } = useProject(p => p.meta);
  const setScreen = useStudio(s => s.setScreen);
  const [versions, setVersions] = useState<ProjectVersion[]>([]);
  const [work, setWork] = useState<Work>({ state: 'loading' });
  const [label, setLabel] = useState('');
  const busy = work.state === 'working';

  useEffect(() => {
    let cancelled = false;
    fetchVersions(id).then(
      list => {
        if (cancelled) return;
        setVersions(list);
        setWork({ state: 'idle' });
      },
      (e: unknown) => {
        if (!cancelled) setWork({ state: 'failed', reason: errMsg(e) });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [id]);

  const run = async (task: () => Promise<void>) => {
    setWork({ state: 'working' });
    try {
      await flushSave();
      await task();
      setWork({ state: 'idle' });
    } catch (e) {
      setWork({ state: 'failed', reason: errMsg(e) });
    }
  };
  const keep = () =>
    run(async () => {
      setVersions(await keepVersion(id, label.trim()));
      setLabel('');
    });
  const restore = (version: ProjectVersion) =>
    run(async () => {
      await restoreVersion(id, version.id);
      location.reload();
    });

  return (
    <Dialog.Root
      open
      onOpenChange={open => {
        if (!open && !busy) setScreen({ kind: 'editor' });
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
              void keep();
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
          {work.state === 'failed' && <p className="home-status err">{work.reason}</p>}
          <ul className="versions-list">
            {versions.map(version => (
              <li key={version.id} className="versions-row">
                <span className={'versions-name' + (version.label ? '' : ' auto')}>
                  {version.label || 'Automatic copy'}
                </span>
                <span className="versions-facts">
                  {savedAt(version.saved)} · {version.clips} clips
                </span>
                <button className="tb" disabled={busy} onClick={() => void restore(version)}>
                  Restore
                </button>
              </li>
            ))}
          </ul>
          {work.state === 'idle' && versions.length === 0 && (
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
