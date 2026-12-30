import { AlertDialog } from '@base-ui/react/alert-dialog';
import { useMutation } from '@tanstack/react-query';
import { reopenProject } from '../app/open-project.ts';
import { currentProject, useProject } from '../store.ts';
import { overwriteOtherWindow } from '../store/persistence.ts';

export function OtherWindowDialog() {
  const name = useProject(p => p.meta.name);
  const keepThis = useMutation({
    mutationFn: () => overwriteOtherWindow(currentProject()),
    meta: { doing: 'Saving…', failed: "This window's version was not saved yet" },
  });
  const takeNewer = useMutation({
    mutationFn: reopenProject,
    meta: { doing: 'Loading…', failed: 'The newer version was not loaded' },
  });
  const busy = keepThis.isPending || takeNewer.isPending;
  return (
    <AlertDialog.Root open>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="scrim" />
        <AlertDialog.Popup className="sheet">
          <AlertDialog.Title className="sheet-title">“{name}” was changed in another window</AlertDialog.Title>
          <AlertDialog.Description className="sheet-desc">
            Saving stopped here so neither window overwrites the other. If you keep this window's version, the newer one
            stays in Versions.
          </AlertDialog.Description>
          <div className="actions">
            <button className="tb" disabled={busy} onClick={() => keepThis.mutate()}>
              Keep this window's version
            </button>
            <button className="tb prominent" autoFocus disabled={busy} onClick={() => takeNewer.mutate()}>
              Load the newer version
            </button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
