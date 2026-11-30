/* The studio: boot, app-wide behaviour (depth jobs, shortcuts, status, accent) and the editor's panel layout. */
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
  const project = useStudio(s => s.project),
    view = useStudio(s => s.view);
  if (!project)
    return (
      <div className="empty" style={{ padding: 30 }}>
        {bootMessage}
      </div>
    );
  return (
    <div
      className={
        'app' +
        (view.showLibrary ? '' : ' nolib') +
        (view.showInspector ? '' : ' noins') +
        (view.cinema ? ' cinema' : '')
      }
      style={{ '--tlh': (view.tlh || 340) + 'px' }}
    >
      <Toolbar />
      {view.showLibrary && <Library />}
      <Viewer />
      {view.showInspector && <Inspector />}
      <Timeline />
      <Toast />
      <ShortcutSheet />
    </div>
  );
}
