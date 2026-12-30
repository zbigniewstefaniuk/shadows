import { useIsMutating, useMutation } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useBroughtOverSaves } from '../../app/browser-saves.ts';
import { importProjectFile } from '../../app/import-saves.ts';
import { arrangeProjects, type ProjectOrder } from '../../model/project-list.ts';
import { useMedia } from '../../server/media.ts';
import { refreshProjectList, useProjects } from '../../server/projects.ts';
import { useSongs } from '../../server/songs.ts';
import { useStudio } from '../../store.ts';
import { FileButton } from '../controls/file-button.tsx';
import { Icon, icons } from '../controls/icons.tsx';
import { Popup } from '../controls/popup.tsx';
import { ProjectCard } from './project-card.tsx';

const ORDER_LABELS: Record<ProjectOrder, string> = { saved: 'Last saved', name: 'Name', song: 'Song' };

export function ProjectsPage() {
  const { projects } = useProjects();
  const songs = useSongs();
  const navigate = useNavigate();
  const order = useStudio(s => s.view.projectOrder);
  const setView = useStudio(s => s.setView);
  const [query, setQuery] = useState('');
  const songName = (songId: string) => songs.find(song => song.id === songId)?.name ?? '';
  const shown = arrangeProjects(projects, { query, order, songName });
  return (
    <>
      <div className="home-tools">
        <form
          className="home-find"
          onSubmit={e => {
            e.preventDefault();
            if (shown.length) void navigate({ to: '/projects/$projectId', params: { projectId: shown[0].id } });
          }}
        >
          <input
            type="search"
            className="num home-text"
            autoFocus
            placeholder="Find a project or a song"
            title="Enter opens the first one"
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
        </form>
        <div className="home-order">
          <Popup value={order} options={ORDER_LABELS} onChange={projectOrder => setView({ projectOrder })} />
        </div>
        <HomeActions />
      </div>
      <BroughtOverSaves />
      <div className="home-grid">
        {shown.map(project => (
          <ProjectCard key={project.id} project={project} />
        ))}
      </div>
      {shown.length === 0 && <p className="home-status">No project matches “{query}”.</p>}
    </>
  );
}

function BroughtOverSaves() {
  const result = useBroughtOverSaves();
  if (result.state === 'failed')
    return <p className="home-status err">This browser's old saves were not all brought over ({result.reason}).</p>;
  return (
    result.names.length > 0 && (
      <p className="home-status">Brought this browser's old saves over as projects: {result.names.join(', ')}</p>
    )
  );
}

function HomeActions() {
  const { projects, removed } = useProjects();
  const media = useMedia();
  const navigate = useNavigate();
  const busy = useIsMutating() > 0;
  const importFile = useMutation({
    mutationFn: (file: File) =>
      importProjectFile(
        file,
        media.map(item => item.id),
        projects.map(project => project.name),
      ),
    onSuccess: async projectId => {
      await refreshProjectList();
      await navigate({ to: '/projects/$projectId', params: { projectId } });
    },
    meta: { doing: 'Importing the project file…', failed: 'The project file was not imported' },
  });
  return (
    <div className="home-bar-actions">
      <Link to="/trash" className="tb">
        Trash{removed.length > 0 && ` (${removed.length})`}
      </Link>
      <FileButton accept=".json" disabled={busy} onPick={file => importFile.mutate(file)}>
        Import project file…
      </FileButton>
      <Link to="/new" className="tb prominent">
        <Icon d={icons.plus} /> New project
      </Link>
    </div>
  );
}
