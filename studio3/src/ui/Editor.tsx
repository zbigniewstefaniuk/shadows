import { Outlet, useMatchRoute } from '@tanstack/react-router';
import { PanelGuard } from '../app/PanelGuard.tsx';
import { ShortcutSheet } from '../app/ShortcutSheet.tsx';
import { shortcutFor } from '../app/shortcuts.ts';
import { useOtherWindowCheck } from '../app/useOtherWindowCheck.ts';
import { usePreviewFollowsSelection } from '../app/usePreviewFollowsSelection.ts';
import { useProjectAccent } from '../app/useProjectAccent.ts';
import { useSafeLeaving } from '../app/useSafeLeaving.ts';
import { APP_NAME } from '../constants.ts';
import { playState, studio, useProject, useStudio } from '../store.ts';
import { useKeyboard } from './controls/useKeyboard.ts';
import Inspector from './Inspector.tsx';
import Library from './Library.tsx';
import { OtherWindowDialog } from './OtherWindowDialog.tsx';
import Timeline from './Timeline.tsx';
import Toolbar from './Toolbar.tsx';
import Viewer from './Viewer.tsx';

export function Editor() {
  const matchRoute = useMatchRoute();
  const isFront = matchRoute({ to: '/projects/$projectId' }) !== false;
  useOtherWindowCheck();
  useSafeLeaving();
  useProjectAccent();
  usePreviewFollowsSelection();
  useKeyboard(e => (isFront ? shortcutFor(e, studio(), playState()) : null));
  const name = useProject(p => p.meta.name);
  const saveState = useStudio(s => s.save.state);
  const showLibrary = useStudio(s => s.view.showLibrary);
  const showInspector = useStudio(s => s.view.showInspector);
  const cinema = useStudio(s => !!s.view.cinema);
  const timelineHeight = useStudio(s => s.view.tlh);
  return (
    <div
      className={'app' + (showLibrary ? '' : ' nolib') + (showInspector ? '' : ' noins') + (cinema ? ' cinema' : '')}
      style={{ '--tlh': timelineHeight + 'px' }}
    >
      <title>{`${name} · ${APP_NAME}`}</title>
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
      <ShortcutSheet />
      <Outlet />
      {saveState === 'conflict' && <OtherWindowDialog />}
    </div>
  );
}
