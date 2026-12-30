import { useEffect, useState } from 'react';
import { studio, useProject } from '../store.ts';
import type { ProjectMeta } from '../model/types.ts';
import { openProject, recentProjectIds, storeRecentProjects } from '../store/persistence.ts';
import { fetchProjects } from '../store/projectServer.ts';
import { errMsg } from '../util.ts';
import { ProjectDetails } from './ProjectDetails.tsx';

const openTab = (tab: ProjectMeta) =>
  openProject(tab.id).catch((e: unknown) =>
    studio().setStatus(`“${tab.name}” was not opened: the open project is not saved yet (${errMsg(e)}).`),
  );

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
          <ProjectDetails key={tab.id} />
        ) : (
          <div key={tab.id} className="ptab-tab">
            <button className="ptab-open" title={`Open ${tab.name}`} onClick={() => void openTab(tab)}>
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
