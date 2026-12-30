import { useIsMutating, useMutation } from '@tanstack/react-query';
import { showProjectList, takeOutOfTrash, useProjects, type ProjectEntry } from '../../server/projects.ts';
import { useSongs } from '../../server/songs.ts';
import { savedAt } from '../dates.ts';
import { Subpage } from './subpage.tsx';

export function TrashPage() {
  const { removed } = useProjects();
  return (
    <Subpage title="Trash">
      {removed.length ? (
        <ul className="versions-list">
          {removed.map(project => (
            <TrashRow key={project.id} project={project} />
          ))}
        </ul>
      ) : (
        <p className="home-status">The trash is empty.</p>
      )}
    </Subpage>
  );
}

function TrashRow({ project }: { project: ProjectEntry }) {
  const song = useSongs().find(entry => entry.id === project.songId)?.name ?? 'no song';
  const busy = useIsMutating() > 0;
  const restore = useMutation({
    mutationFn: () => takeOutOfTrash(project.id),
    onSuccess: showProjectList,
    meta: { doing: `Restoring ${project.name}…`, failed: `${project.name} was not restored` },
  });
  return (
    <li className="versions-row">
      <span className="versions-name">
        <i className="ptab-dot" style={{ background: project.accent.hex }} /> {project.name}
      </span>
      <span className="versions-facts">
        {song} · saved {savedAt(project.saved)}
      </span>
      <button className="tb" disabled={busy} onClick={() => restore.mutate()}>
        Restore
      </button>
    </li>
  );
}
