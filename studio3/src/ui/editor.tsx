import { Outlet, useMatchRoute } from '@tanstack/react-router';
import { PanelGuard } from '../app/panel-guard.tsx';
import { ShortcutSheet } from '../app/shortcut-sheet.tsx';
import { shortcutFor } from '../app/shortcuts.ts';
import { useOtherWindowCheck } from '../app/use-other-window-check.ts';
import { useCommitBeforePress } from '../app/use-commit-before-press.ts';
import { usePreviewFollowsSelection } from '../app/use-preview-follows-selection.ts';
import { useProjectAccent } from '../app/use-project-accent.ts';
import { useSafeLeaving } from '../app/use-safe-leaving.ts';
import { APP_NAME } from '../constants.ts';
import { playState, studio, useProject, useStudio } from '../store.ts';
import { useKeyboard } from './controls/use-keyboard.ts';
import Inspector from './inspector.tsx';
import Library from './library.tsx';
import { PictureBrowser } from './picture-browser/picture-browser.tsx';
import { OtherWindowDialog } from './other-window-dialog.tsx';
import { Storyboard } from './storyboard/storyboard.tsx';
import Timeline from './timeline.tsx';
import Toolbar from './toolbar.tsx';
import Viewer from './viewer.tsx';

export function Editor() {
  const matchRoute = useMatchRoute();
  const isFront = matchRoute({ to: '/projects/$projectId' }) !== false;
  useOtherWindowCheck();
  useSafeLeaving();
  useProjectAccent();
  usePreviewFollowsSelection();
  useCommitBeforePress();
  useKeyboard(e => (isFront ? shortcutFor(e, studio(), playState()) : null));
  const name = useProject(p => p.meta.name);
  const saveState = useStudio(s => s.save.state);
  const showLibrary = useStudio(s => s.view.showLibrary);
  const showInspector = useStudio(s => s.view.showInspector);
  const cinema = useStudio(s => !!s.view.cinema);
  const isPicking = useStudio(s => s.view.picking !== null);
  const filmView = useStudio(s => s.view.filmView);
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
        {filmView === 'storyboard' ? <Storyboard /> : <Timeline />}
      </PanelGuard>
      {isPicking && (
        <PanelGuard name="The picture browser" className="picture-browser">
          <PictureBrowser />
        </PanelGuard>
      )}
      <ShortcutSheet />
      <Outlet />
      {saveState === 'conflict' && <OtherWindowDialog />}
    </div>
  );
}
