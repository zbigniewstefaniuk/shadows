import { useStudio } from '../../store.ts';
import { takeOutOfTrash, type ProjectEntry } from '../../store/projectServer.ts';
import { savedAt } from '../dates.ts';
import { useHome } from './HomeContext.ts';

export function TrashPage() {
  const { list } = useHome();
  return list.removed.length ? (
    <ul className="versions-list">
      {list.removed.map(project => (
        <TrashRow key={project.id} project={project} />
      ))}
    </ul>
  ) : (
    <p className="home-status">The trash is empty.</p>
  );
}

function TrashRow({ project }: { project: ProjectEntry }) {
  const { busy, run, showList } = useHome();
  const song = useStudio(s => s.songs.find(entry => entry.id === project.songId)?.name ?? 'no song');
  const restore = () => run(`Restoring ${project.name}…`, async () => showList(await takeOutOfTrash(project.id)));
  return (
    <li className="versions-row">
      <span className="versions-name">
        <i className="ptab-dot" style={{ background: project.accent.hex }} /> {project.name}
      </span>
      <span className="versions-facts">
        {song} · saved {savedAt(project.saved)}
      </span>
      <button className="tb" disabled={busy} onClick={() => void restore()}>
        Restore
      </button>
    </li>
  );
}
