import { useEffect, useState } from 'react';
import { useProject } from '../store.ts';
import type { ProjectMeta } from '../model/types.ts';
import { fetchProjects, openProject, recentProjectIds, storeRecentProjects } from '../store/persistence.ts';

export function ProjectTabs() {
  const current = useProject(p => p.meta);
  const [others, setOthers] = useState<ProjectMeta[]>([]);
  const [ids, setIds] = useState(recentProjectIds);
  useEffect(() => {
    let cancelled = false;
    fetchProjects().then(
      list => {
        if (!cancelled) setOthers(list.projects);
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, []);
  const tabs = ids
    .map(id => (id === current.id ? current : others.find(entry => entry.id === id)))
    .filter(entry => entry !== undefined);
  return (
    <div className="ptab-strip">
      {tabs.map(tab =>
        tab.id === current.id ? (
          <div key={tab.id} className="ptab-tab on" title="The open project">
            <i className="ptab-dot" style={{ background: tab.accent.hex }} />
            <span className="ptab-name">{tab.name}</span>
          </div>
        ) : (
          <div key={tab.id} className="ptab-tab">
            <button className="ptab-open" title={`Open ${tab.name}`} onClick={() => void openProject(tab.id)}>
              <i className="ptab-dot" style={{ background: tab.accent.hex }} />
              <span className="ptab-name">{tab.name}</span>
            </button>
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
