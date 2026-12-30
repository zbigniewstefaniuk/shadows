import { useStudio, studio, playState } from './store.ts';
import Toolbar from './ui/Toolbar.tsx';
import Library from './ui/Library.tsx';
import Viewer from './ui/Viewer.tsx';
import Inspector from './ui/Inspector.tsx';
import Timeline from './ui/Timeline.tsx';
import { useKeyboard } from './ui/controls/useKeyboard.ts';
import { CrashGuard } from './app/CrashGuard.tsx';
import { PanelGuard } from './app/PanelGuard.tsx';
import { FileDrop } from './app/FileDrop.tsx';
import { Notices } from './app/Notices.tsx';
import { CrashRecovery, RecoveryScreen } from './app/RecoveryScreen.tsx';
import { useBootProject } from './app/useBootProject.ts';
import { useDepthJobs } from './app/useDepthJobs.ts';
import { shortcutFor } from './app/shortcuts.ts';
import { useSaveOnLeave } from './app/useSaveOnLeave.ts';
import { useStatusAutoClear } from './app/useStatusAutoClear.ts';
import { useProjectLook } from './app/useProjectLook.ts';
import { usePreviewFollowsSelection } from './app/usePreviewFollowsSelection.ts';
import Toast from './app/Toast.tsx';
import { useOtherWindowCheck } from './app/useOtherWindowCheck.ts';
import { useRememberedView } from './app/useRememberedView.ts';
import { OtherWindowDialog } from './ui/OtherWindowDialog.tsx';
import { ProjectsHome } from './ui/projects/ProjectsHome.tsx';
import { VersionsDialog } from './ui/VersionsDialog.tsx';
import { ShortcutSheet } from './app/ShortcutSheet.tsx';

function Editor() {
  const screen = useStudio(s => s.screen);
  const saveState = useStudio(s => s.save.state);
  useOtherWindowCheck();
  useRememberedView();
  useKeyboard(e => (screen.kind === 'editor' ? shortcutFor(e, studio(), playState()) : null));
  const showLibrary = useStudio(s => s.view.showLibrary);
  const showInspector = useStudio(s => s.view.showInspector);
  const cinema = useStudio(s => !!s.view.cinema);
  const timelineHeight = useStudio(s => s.view.tlh);
  return (
    <div
      className={'app' + (showLibrary ? '' : ' nolib') + (showInspector ? '' : ' noins') + (cinema ? ' cinema' : '')}
      style={{ '--tlh': timelineHeight + 'px' }}
    >
      <Toolbar />
      {showLibrary && (
        <PanelGuard name="The library" className="library">
          <Library />
        </PanelGuard>
      )}
      <Viewer />
      {showInspector && (
        <PanelGuard name="The inspector" className="inspector">
          <Inspector />
        </PanelGuard>
      )}
      <PanelGuard name="The timeline" className="timeline">
        <Timeline />
      </PanelGuard>
      <Toast />
      <ShortcutSheet />
      {(screen.kind === 'projects' || screen.kind === 'newProject') && <ProjectsHome key={JSON.stringify(screen)} />}
      {screen.kind === 'versions' && <VersionsDialog />}
      {saveState === 'conflict' && <OtherWindowDialog />}
    </div>
  );
}

function Studio() {
  const boot = useBootProject();
  useDepthJobs();
  useStatusAutoClear();
  useSaveOnLeave();
  useProjectLook();
  usePreviewFollowsSelection();
  switch (boot.state) {
    case 'loading':
      return <div className="empty">Loading the project…</div>;
    case 'failed':
      return <RecoveryScreen reason={boot.reason} />;
    case 'ready':
      return <Editor />;
  }
}

export default function App() {
  return (
    <>
      <CrashGuard fallback={<CrashRecovery />}>
        <Studio />
      </CrashGuard>
      <FileDrop />
      <Notices />
    </>
  );
}
