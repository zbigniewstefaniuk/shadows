import { Suspense, use, useState } from 'react';
import { rememberProject } from '../store/persistence.ts';
import { fetchProjects, type ProjectList } from '../store/projectServer.ts';
import { CrashGuard, useCrash } from './CrashGuard.tsx';

function openInstead(id: string) {
  rememberProject(id);
  location.reload();
}

function OtherProjects({ list }: { list: Promise<ProjectList> }) {
  const { projects } = use(list);
  return (
    <div className="recovery-list">
      {projects.map(project => (
        <button key={project.id} className="tb" onClick={() => openInstead(project.id)}>
          <i className="ptab-dot" style={{ background: project.accent.hex }} /> {project.name}
        </button>
      ))}
    </div>
  );
}

export function RecoveryScreen({ reason }: { reason: string }) {
  const [list] = useState(fetchProjects);
  return (
    <main className="recovery" role="alert">
      <h1>This project could not be opened</h1>
      <p>{reason}</p>
      <p>Nothing was deleted. Try again, or open another project:</p>
      <CrashGuard fallback={<p>The studio server is not answering, so the projects cannot be listed.</p>}>
        <Suspense fallback={<p>Loading the projects…</p>}>
          <OtherProjects list={list} />
        </Suspense>
      </CrashGuard>
      <button className="tb prominent" onClick={() => location.reload()}>
        Try again
      </button>
    </main>
  );
}

export function CrashRecovery() {
  const { reason } = useCrash();
  return <RecoveryScreen reason={reason} />;
}
