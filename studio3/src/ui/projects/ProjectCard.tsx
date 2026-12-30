import { useState } from 'react';
import { shortTime } from '../../model/song.ts';
import { studio, useProject, useStudio } from '../../store.ts';
import { flushSave, openProject } from '../../store/persistence.ts';
import {
  duplicateProject,
  fetchProjects,
  removeProject,
  renameProject,
  type ProjectEntry,
} from '../../store/projectServer.ts';
import { savedAt } from '../dates.ts';
import { useCardSummary } from './cardSummary.ts';
import { useHome } from './HomeContext.ts';
import { Thumb } from './Thumb.tsx';

type CardMode = 'shown' | 'renaming' | 'removing';

export function ProjectCard({ project }: { project: ProjectEntry }) {
  const { busy, open } = useHome();
  const isOpen = useProject(p => p.meta.id === project.id);
  const song = useStudio(s => s.songs.find(entry => entry.id === project.songId));
  const { facts, thumbs } = useCardSummary(project.id);
  const [mode, setMode] = useState<CardMode>('shown');
  const songFacts = song ? [song.name, shortTime(song.duration)] : ['no song'];
  const done = () => setMode('shown');
  return (
    <article className={'home-card' + (isOpen ? ' on' : '')} style={{ '--card-accent': project.accent.hex }}>
      <button
        className="home-thumbs"
        disabled={busy}
        title={isOpen ? 'Back to this project' : 'Open this project'}
        onClick={() => open(project)}
      >
        {thumbs.map(item => (
          <Thumb key={item.id} item={item} />
        ))}
        {isOpen && <span className="home-badge">Open</span>}
      </button>
      <div className="home-card-body">
        {mode === 'renaming' ? (
          <RenameField project={project} onDone={done} />
        ) : (
          <div className="home-name">{project.name}</div>
        )}
        <div className="home-facts">{[...songFacts, ...facts].join(' · ')}</div>
        <div className="home-saved">Saved {savedAt(project.saved)}</div>
      </div>
      {mode === 'removing' ? (
        <RemoveQuestion project={project} onDone={done} />
      ) : (
        <CardActions project={project} onMode={setMode} />
      )}
    </article>
  );
}

function CardActions({ project, onMode }: { project: ProjectEntry; onMode: (mode: CardMode) => void }) {
  const { list, busy, run, showList } = useHome();
  const duplicate = () =>
    run(`Duplicating ${project.name}…`, async () => {
      await flushSave();
      await duplicateProject(project.id);
      showList(await fetchProjects());
    });
  return (
    <div className="home-card-actions">
      <button className="tb" disabled={busy} onClick={() => onMode('renaming')}>
        Rename
      </button>
      <button className="tb" disabled={busy} onClick={() => void duplicate()}>
        Duplicate
      </button>
      <button className="tb" disabled={busy || list.projects.length < 2} onClick={() => onMode('removing')}>
        Remove
      </button>
    </div>
  );
}

function RenameField({ project, onDone }: { project: ProjectEntry; onDone: () => void }) {
  const { run, showList } = useHome();
  const isOpen = useProject(p => p.meta.id === project.id);
  const [name, setName] = useState(project.name);
  const renameOpen = async (next: string) => {
    studio().edit(p => {
      p.meta.name = next;
    });
    await flushSave();
    return fetchProjects();
  };
  const rename = () =>
    run('Renaming…', async () => {
      const next = name.trim();
      if (!next) return;
      showList(await (isOpen ? renameOpen(next) : renameProject(project.id, next)));
      onDone();
    });
  return (
    <input
      className="num home-text"
      value={name}
      autoFocus
      onChange={e => setName(e.target.value)}
      onKeyDown={e => {
        if (e.key === 'Enter') void rename();
        if (e.key === 'Escape') onDone();
        e.stopPropagation();
      }}
    />
  );
}

function RemoveQuestion({ project, onDone }: { project: ProjectEntry; onDone: () => void }) {
  const { busy, run, showList } = useHome();
  const isOpen = useProject(p => p.meta.id === project.id);
  const remove = () =>
    run(`Removing ${project.name}…`, async () => {
      const list = await removeProject(project.id);
      if (isOpen) await openProject(list.projects[0].id);
      else showList(list);
    });
  return (
    <div className="home-confirm">
      <span>Move it to the trash? You can bring it back from there.</span>
      <button className="tb" disabled={busy} onClick={onDone}>
        Cancel
      </button>
      <button className="tb prominent danger" disabled={busy} onClick={() => void remove()}>
        Remove
      </button>
    </div>
  );
}
