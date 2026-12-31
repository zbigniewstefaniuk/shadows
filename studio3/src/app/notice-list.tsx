import { Toast } from '@base-ui/react/toast';
import { Link, useParams } from '@tanstack/react-router';
import { NOTICE_MS } from '../constants.ts';
import type { SongMap } from '../model/song.ts';
import { studio, useStudio } from '../store.ts';
import { notices, type NoticeData } from './notices.ts';
import { showSongs } from './show-songs.ts';
import { useChangeSong } from './use-change-song.ts';

interface NoticeActionsProps {
  data: NoticeData;
  onDone: () => void;
}

function NoticeActions({ data, onDone }: NoticeActionsProps) {
  if (data.kind === 'song-imported') return <ImportedSongActions song={data.song} onDone={onDone} />;
  if (data.kind === 'media-untidy') return <UntidyMediaActions onDone={onDone} />;
  return (
    <div className="notice-actions">
      <button
        className="tb prominent"
        onClick={() => {
          showSongs();
          onDone();
        }}
      >
        Choose another song
      </button>
    </div>
  );
}

function ImportedSongActions({ song, onDone }: { song: SongMap; onDone: () => void }) {
  // oxlint-disable-next-line typescript/no-unsafe-assignment
  const { projectId } = useParams({ strict: false });
  const change = useChangeSong();
  return (
    <div className="notice-actions">
      {projectId && (
        <button
          className="tb prominent"
          disabled={change.isPending}
          onClick={() => {
            change.mutate(song);
            onDone();
          }}
        >
          Use in this project
        </button>
      )}
      <Link className={'tb' + (projectId ? '' : ' prominent')} to="/new" search={{ song: song.id }} onClick={onDone}>
        New project with this song
      </Link>
    </div>
  );
}

function UntidyMediaActions({ onDone }: { onDone: () => void }) {
  const isEditing = useStudio(s => s.project !== null);
  if (!isEditing) return null;
  return (
    <div className="notice-actions">
      <button
        className="tb prominent"
        onClick={() => {
          studio().setView({ showLibrary: true, library: 'media', tidying: true });
          onDone();
        }}
      >
        Review
      </button>
    </div>
  );
}

function NoticeList() {
  const { toasts } = Toast.useToastManager<NoticeData>();
  return toasts.map(toast => (
    <Toast.Root key={toast.id} toast={toast} className="notice">
      <Toast.Content className="notice-body">
        <Toast.Title className="notice-title" />
        <Toast.Description className="notice-text" />
        {toast.data && <NoticeActions data={toast.data} onDone={() => notices.close(toast.id)} />}
      </Toast.Content>
      <Toast.Close className="notice-close" aria-label="Close this message">
        ×
      </Toast.Close>
    </Toast.Root>
  ));
}

export function Notices() {
  return (
    <Toast.Provider toastManager={notices} timeout={NOTICE_MS}>
      <Toast.Portal>
        <Toast.Viewport className="notices">
          <NoticeList />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  );
}
