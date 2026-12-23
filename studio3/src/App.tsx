import { useState } from 'react';
import { useStudio, studio, playState } from './store.ts';
import Toolbar from './ui/Toolbar.tsx';
import Library from './ui/Library.tsx';
import Viewer from './ui/Viewer.tsx';
import Inspector from './ui/Inspector.tsx';
import Timeline from './ui/Timeline.tsx';
import { useKeyboard } from './ui/controls/useKeyboard.ts';
import { useBootProject } from './app/useBootProject.ts';
import { useDepthJobs } from './app/useDepthJobs.ts';
import { shortcutFor } from './app/shortcuts.ts';
import { useStatusAutoClear } from './app/useStatusAutoClear.ts';
import { useProjectLook } from './app/useProjectLook.ts';
import Toast from './app/Toast.tsx';
import { ProjectsHome } from './ui/ProjectsHome.tsx';
import { firstLoadOfSession } from './store/persistence.ts';
import { ShortcutSheet } from './app/ShortcutSheet.tsx';

export default function App() {
  const bootMessage = useBootProject();
  useDepthJobs();
  const [homeOpen, setHomeOpen] = useState(firstLoadOfSession);
  useKeyboard(e => (homeOpen ? null : shortcutFor(e, studio(), playState())));
  useStatusAutoClear();
  useProjectLook();
  const project = useStudio(s => s.project);
  const showLibrary = useStudio(s => s.view.showLibrary);
  const showInspector = useStudio(s => s.view.showInspector);
  const cinema = useStudio(s => !!s.view.cinema);
  const timelineHeight = useStudio(s => s.view.tlh || 340);
  if (!project)
    return (
      <div className="empty" style={{ padding: 30 }}>
        {bootMessage}
      </div>
    );
  return (
    <div
      className={'app' + (showLibrary ? '' : ' nolib') + (showInspector ? '' : ' noins') + (cinema ? ' cinema' : '')}
      style={{ '--tlh': timelineHeight + 'px' }}
    >
      <Toolbar onOpenProjects={() => setHomeOpen(true)} />
      {showLibrary && <Library />}
      <Viewer />
      {showInspector && <Inspector />}
      <Timeline />
      <Toast />
      <ShortcutSheet />
      {homeOpen && <ProjectsHome onClose={() => setHomeOpen(false)} />}
    </div>
  );
}
