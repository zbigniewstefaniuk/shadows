import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { projectsQuery } from '../server/projects.ts';
import { errMsg } from '../util.ts';

function OtherProjects() {
  const { data, isError } = useQuery(projectsQuery);
  if (isError) return <p>The studio server is not answering, so the projects cannot be listed.</p>;
  if (!data) return <p>Loading the projects…</p>;
  return (
    <div className="recovery-list">
      {data.projects.map(project => (
        <Link key={project.id} className="tb" to="/projects/$projectId" params={{ projectId: project.id }}>
          <i className="ptab-dot" style={{ background: project.accent.hex }} /> {project.name}
        </Link>
      ))}
    </div>
  );
}

export function RecoveryScreen({ error }: { error: unknown }) {
  return (
    <main className="recovery" role="alert">
      <h1>This page could not be opened</h1>
      <p>{errMsg(error)}</p>
      <p>Nothing was deleted. Try again, or open a project:</p>
      <OtherProjects />
      <button className="tb prominent" onClick={() => location.reload()}>
        Try again
      </button>
    </main>
  );
}
