import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { projectsQuery } from '../server/projects.ts';
import { useProject } from '../store.ts';
import { recentProjectIds, storeRecentProjects } from '../store/persistence.ts';
import { ProjectDetails } from './project-details.tsx';

export function ProjectTabs() {
  const currentId = useProject(p => p.meta.id);
  const { data } = useQuery(projectsQuery);
  const [ids, setIds] = useState(recentProjectIds);
  const tabs = ids.map(id => data?.projects.find(entry => entry.id === id)).filter(entry => entry !== undefined);
  return (
    <div className="ptab-strip">
      {tabs.map(tab =>
        tab.id === currentId ? (
          <ProjectDetails key={tab.id} />
        ) : (
          <div key={tab.id} className="ptab-tab">
            <Link
              className="ptab-open"
              to="/projects/$projectId"
              params={{ projectId: tab.id }}
              title={`Open ${tab.name}`}
            >
              <i className="ptab-dot" style={{ background: tab.accent.hex }} />
              <span className="ptab-name">{tab.name}</span>
            </Link>
            <button
              className="ptab-close"
              title="Take this tab away (the project stays)"
              onClick={() => setIds(storeRecentProjects(ids.filter(id => id !== tab.id)))}
            >
              ×
            </button>
          </div>
        ),
      )}
    </div>
  );
}
