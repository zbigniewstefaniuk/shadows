import { useState, type ReactNode } from 'react';
import { arrangeProjects, type ProjectOrder } from '../../model/projectList.ts';
import { useStudio } from '../../store.ts';
import { Popup } from '../controls/Popup.tsx';
import { useHome } from './HomeContext.ts';
import { ProjectCard } from './ProjectCard.tsx';

const ORDER_LABELS: Record<ProjectOrder, string> = { saved: 'Last saved', name: 'Name', song: 'Song' };

export function ProjectsPage({ children }: { children: ReactNode }) {
  const { list, open } = useHome();
  const songs = useStudio(s => s.songs);
  const order = useStudio(s => s.view.projectOrder);
  const setView = useStudio(s => s.setView);
  const [query, setQuery] = useState('');
  const songName = (songId: string) => songs.find(song => song.id === songId)?.name ?? '';
  const shown = arrangeProjects(list.projects, { query, order, songName });
  return (
    <>
      <div className="home-tools">
        <form
          className="home-find"
          onSubmit={e => {
            e.preventDefault();
            if (shown.length) open(shown[0]);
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
        <div className="home-bar-actions">{children}</div>
      </div>
      <div className="home-grid">
        {shown.map(project => (
          <ProjectCard key={project.id} project={project} />
        ))}
      </div>
      {shown.length === 0 && <p className="home-status">No project matches “{query}”.</p>}
    </>
  );
}
