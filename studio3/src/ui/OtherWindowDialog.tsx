import { AlertDialog } from '@base-ui/react/alert-dialog';
import { currentProject, studio, useProject } from '../store.ts';
import { overwriteOtherWindow, takeOtherWindow } from '../store/persistence.ts';
import { errMsg } from '../util.ts';

const keepThisWindow = () =>
  overwriteOtherWindow(currentProject()).catch((e: unknown) =>
    studio().setStatus(`This window's version was not saved yet (${errMsg(e)}).`),
  );

export function OtherWindowDialog() {
  const name = useProject(p => p.meta.name);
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
            <button className="tb" onClick={() => void keepThisWindow()}>
              Keep this window's version
            </button>
            <button className="tb prominent" autoFocus onClick={takeOtherWindow}>
              Load the newer version
            </button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
