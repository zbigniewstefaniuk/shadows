import { Dialog } from '@base-ui/react/dialog';
import { SONG, type SongMap } from '../../model/song.ts';
import { NEUTRAL_SONG } from '../../constants.ts';

interface RemoveSongDialogProps {
  song: SongMap;
  busy: boolean;
  onCancel: () => void;
  onRemove: (song: SongMap) => void;
}

export function RemoveSongDialog({ song, busy, onCancel, onRemove }: RemoveSongDialogProps) {
  const isOpenSong = song.id === SONG.id;
  return (
    <Dialog.Root
      open
      onOpenChange={open => {
        if (!open && !busy) onCancel();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="scrim" />
        <Dialog.Popup className="sheet">
          <Dialog.Title className="sheet-title">Remove “{song.name}”?</Dialog.Title>
          <Dialog.Description className="sheet-desc">
            It leaves the song list. Its files move to assets/songs/_removed, so nothing is lost.
            {isOpenSong ? ` This project then keeps its edit on a plain ${NEUTRAL_SONG.bpm} BPM grid.` : ''}
          </Dialog.Description>
          <div className="actions">
            <button className="tb" disabled={busy} onClick={onCancel}>
              Cancel
            </button>
            <button className="tb prominent danger" disabled={busy} onClick={() => onRemove(song)}>
              {busy ? 'Removing…' : 'Remove'}
            </button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
