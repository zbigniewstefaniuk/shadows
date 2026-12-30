import { useIsMutating, useMutation } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { shortTime } from '../../model/song.ts';
import {
  duplicateProject,
  refreshProjectList,
  removeProject,
  renameProject,
  showProjectList,
  useProjects,
  type ProjectEntry,
} from '../../server/projects.ts';
import { useSongs } from '../../server/songs.ts';
import { studio, useStudio } from '../../store.ts';
import { flushSave } from '../../store/persistence.ts';
import { savedAt } from '../dates.ts';
import { useCardSummary } from './card-summary.ts';
import { Thumb } from './thumb.tsx';

type CardMode = 'shown' | 'renaming' | 'removing';

const isOpenNow = (id: string) => studio().project?.meta.id === id;

export function ProjectCard({ project }: { project: ProjectEntry }) {
  const isOpen = useStudio(s => s.project?.meta.id === project.id);
  const song = useSongs().find(entry => entry.id === project.songId);
  const { facts, thumbs } = useCardSummary(project);
  const [mode, setMode] = useState<CardMode>('shown');
  const songFacts = song ? [song.name, shortTime(song.duration)] : ['no song'];
  const done = () => setMode('shown');
  return (
    <article className={'home-card' + (isOpen ? ' on' : '')} style={{ '--card-accent': project.accent.hex }}>
      <Link
        to="/projects/$projectId"
        params={{ projectId: project.id }}
        className="home-thumbs"
        aria-label={`Open ${project.name}`}
        title={isOpen ? 'Back to this project' : 'Open this project'}
      >
        {thumbs.map(item => (
          <Thumb key={item.id} item={item} />
        ))}
        {isOpen && <span className="home-badge">Open</span>}
      </Link>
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
  const { projects } = useProjects();
  const busy = useIsMutating() > 0;
  const duplicate = useMutation({
    mutationFn: () => duplicateProject(project.id),
    onSuccess: refreshProjectList,
    meta: { doing: `Duplicating ${project.name}…`, failed: `${project.name} was not duplicated` },
  });
  return (
    <div className="home-card-actions">
      <button className="tb" disabled={busy} onClick={() => onMode('renaming')}>
        Rename
      </button>
      <button className="tb" disabled={busy} onClick={() => duplicate.mutate()}>
        Duplicate
      </button>
      <button className="tb" disabled={busy || projects.length < 2} onClick={() => onMode('removing')}>
        Remove
      </button>
    </div>
  );
}

async function renameOpenProject(name: string) {
  studio().edit(p => {
    p.meta.name = name;
  });
  await flushSave();
  await refreshProjectList();
}

function RenameField({ project, onDone }: { project: ProjectEntry; onDone: () => void }) {
  const [name, setName] = useState(project.name);
  const rename = useMutation({
    mutationFn: async (next: string) => {
      if (isOpenNow(project.id)) await renameOpenProject(next);
      else showProjectList(await renameProject(project.id, next));
    },
    onSuccess: onDone,
    meta: { doing: 'Renaming…', failed: `${project.name} was not renamed` },
  });
  return (
    <input
      className="num home-text"
      aria-label="Project name"
      value={name}
      autoFocus
      onChange={e => setName(e.target.value)}
      onKeyDown={e => {
        if (e.key === 'Enter' && name.trim()) rename.mutate(name.trim());
        if (e.key === 'Escape') onDone();
      }}
    />
  );
}

function RemoveQuestion({ project, onDone }: { project: ProjectEntry; onDone: () => void }) {
  const busy = useIsMutating() > 0;
  const remove = useMutation({
    mutationFn: () => removeProject(project.id),
    onSuccess: list => {
      if (isOpenNow(project.id)) studio().close();
      showProjectList(list);
    },
    meta: { doing: `Removing ${project.name}…`, failed: `${project.name} was not removed` },
  });
  return (
    <div className="home-confirm">
      <span>Move it to the trash? You can bring it back from there.</span>
      <button className="tb" disabled={busy} onClick={onDone}>
        Cancel
      </button>
      <button className="tb prominent danger" disabled={busy} onClick={() => remove.mutate()}>
        Remove
      </button>
    </div>
  );
}
