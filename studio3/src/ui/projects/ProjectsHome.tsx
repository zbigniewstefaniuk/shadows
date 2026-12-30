import { useEffect, useState, type ReactNode } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { importProjectFile } from '../../app/importSaves.ts';
import { APP_NAME } from '../../constants.ts';
import { useProject, useStudio } from '../../store.ts';
import { flushSave, openProject } from '../../store/persistence.ts';
import { fetchProjects, type ProjectEntry, type ProjectList } from '../../store/projectServer.ts';
import { errMsg } from '../../util.ts';
import { FileButton } from '../controls/FileButton.tsx';
import { Icon, icons } from '../controls/icons.tsx';
import { HomeContext, useHome, type HomePage, type HomeWork } from './HomeContext.ts';
import { NewProjectPage } from './NewProjectPage.tsx';
import { ProjectsPage } from './ProjectsPage.tsx';
import { TrashPage } from './TrashPage.tsx';

export function ProjectsHome() {
  const current = useProject(p => p.meta);
  const screen = useStudio(s => s.screen);
  const setScreen = useStudio(s => s.setScreen);
  const [list, setList] = useState<ProjectList | null>(null);
  const [page, setPage] = useState<HomePage>(
    screen.kind === 'newProject' ? { kind: 'new', songId: screen.songId } : { kind: 'projects' },
  );
  const [work, setWork] = useState<HomeWork>({ state: 'idle' });
  const busy = work.state === 'working';

  useEffect(() => {
    let cancelled = false;
    flushSave()
      .catch(() => undefined)
      .then(fetchProjects)
      .then(
        loaded => {
          if (!cancelled) setList(loaded);
        },
        (e: unknown) => {
          if (!cancelled) setWork({ state: 'failed', reason: errMsg(e) });
        },
      );
    return () => {
      cancelled = true;
    };
  }, []);

  const close = () => setScreen({ kind: 'editor' });
  const run = async (label: string, task: () => Promise<void>) => {
    setWork({ state: 'working', label });
    try {
      await task();
      setWork({ state: 'idle' });
    } catch (e) {
      setWork({ state: 'failed', reason: errMsg(e) });
    }
  };
  const open = (project: ProjectEntry) =>
    project.id === current.id ? close() : void run(`Opening ${project.name}…`, () => openProject(project.id));

  return (
    <Dialog.Root
      open
      onOpenChange={isOpen => {
        if (!isOpen && !busy) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Popup className="home">
          <header className="home-bar">
            <button className="tb" disabled={busy} onClick={close} title="Back to the open project (Esc)">
              <Icon d={icons.chev} style={{ transform: 'rotate(90deg)' }} /> {current.name}
            </button>
            <Dialog.Title className="home-title">
              <i className="brand-mark" /> {APP_NAME} · Projects
            </Dialog.Title>
          </header>
          <div className="home-body">
            {work.state === 'working' && <p className="home-status">{work.label}</p>}
            {work.state === 'failed' && <p className="home-status err">{work.reason}</p>}
            {list && (
              <HomeContext value={{ list, busy, run, showList: setList, showPage: setPage, open }}>
                <Page page={page} />
              </HomeContext>
            )}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Page({ page }: { page: HomePage }) {
  switch (page.kind) {
    case 'projects':
      return (
        <ProjectsPage>
          <HomeActions />
        </ProjectsPage>
      );
    case 'trash':
      return (
        <Subpage title="Trash">
          <TrashPage />
        </Subpage>
      );
    case 'new':
      return (
        <Subpage title="New project">
          <NewProjectPage songId={page.songId} />
        </Subpage>
      );
  }
}

function HomeActions() {
  const { list, busy, run, showPage } = useHome();
  const songId = useProject(p => p.meta.songId);
  const media = useStudio(s => s.media);
  const songs = useStudio(s => s.songs);
  const importFile = (file: File) =>
    run(`Importing ${file.name}…`, async () =>
      openProject(
        await importProjectFile(
          file,
          media.map(item => item.id),
        ),
      ),
    );
  return (
    <>
      <button className="tb" disabled={busy || !list.removed.length} onClick={() => showPage({ kind: 'trash' })}>
        Trash{list.removed.length > 0 && ` (${list.removed.length})`}
      </button>
      <FileButton accept=".json" disabled={busy} onPick={file => void importFile(file)}>
        Import project file…
      </FileButton>
      <button
        className="tb prominent"
        disabled={busy}
        onClick={() =>
          showPage({ kind: 'new', songId: (songs.find(song => song.id === songId) ?? songs[0])?.id ?? '' })
        }
      >
        <Icon d={icons.plus} /> New project
      </button>
    </>
  );
}

function Subpage({ title, children }: { title: string; children: ReactNode }) {
  const { busy, showPage } = useHome();
  return (
    <section className="home-subpage">
      <button className="tb" disabled={busy} onClick={() => showPage({ kind: 'projects' })}>
        <Icon d={icons.chev} style={{ transform: 'rotate(90deg)' }} /> All projects
      </button>
      <h2 className="home-heading">{title}</h2>
      {children}
    </section>
  );
}
