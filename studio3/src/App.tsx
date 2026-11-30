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
import { useAccentColor } from './app/useAccentColor.ts';
import Toast from './app/Toast.tsx';
import { ShortcutSheet } from './app/ShortcutSheet.tsx';

export default function App() {
  const bootMessage = useBootProject();
  useDepthJobs();
  useKeyboard(e => shortcutFor(e, studio(), playState()));
  useStatusAutoClear();
  useAccentColor();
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
      <Toolbar />
      {showLibrary && <Library />}
      <Viewer />
      {showInspector && <Inspector />}
      <Timeline />
      <Toast />
      <ShortcutSheet />
    </div>
  );
}
