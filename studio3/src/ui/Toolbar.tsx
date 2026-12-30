import { useState } from 'react';
import { useStudio, currentProject } from '../store.ts';
import { Icon, icons } from './controls/icons.tsx';
import { RenderSheet } from './RenderSheet.tsx';
import { ProjectTabs } from './ProjectTabs.tsx';
import { FormatPicker } from './FormatPicker.tsx';
import { MenuButton } from './controls/MenuButton.tsx';

const SAVE_LABELS = { saved: 'Saved', saving: 'Saving…', failed: 'Not saved', conflict: 'Not saved' } as const;

function SaveLabel() {
  const save = useStudio(s => s.save);
  const setScreen = useStudio(s => s.setScreen);
  return (
    <button
      className={'tb saved' + (save.state === 'failed' ? ' failed' : '')}
      title={
        save.state === 'failed' ? save.reason : 'Every change is saved as you work. Click to see or restore versions.'
      }
      onClick={() => setScreen({ kind: 'versions' })}
    >
      {SAVE_LABELS[save.state]}
    </button>
  );
}

export default function Toolbar() {
  const setScreen = useStudio(s => s.setScreen);
  const showLibrary = useStudio(s => s.view.showLibrary);
  const showInspector = useStudio(s => s.view.showInspector);
  const setView = useStudio(s => s.setView);
  const undo = useStudio(s => s.undo);
  const redo = useStudio(s => s.redo);
  const canUndo = useStudio(s => s.past.length > 0);
  const canRedo = useStudio(s => s.future.length > 0);
  const setStatus = useStudio(s => s.setStatus);
  const [renderSheetOpen, setRenderSheetOpen] = useState(false);
  const save = () => {
    const project = currentProject();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(project, null, 1)], { type: 'application/json' }));
    a.download = `${project.meta.id}-project.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setStatus(`Exported ${project.meta.id}-project.json to your downloads.`);
  };
  return (
    <div className="toolbar">
      <div className="tb-zone left">
        <button
          className={'tb icon' + (showLibrary ? ' on' : '')}
          title="Show or hide the library"
          onClick={() => setView({ showLibrary: !showLibrary })}
        >
          <Icon d={icons.side} />
        </button>
        <button
          className="brand"
          title="All projects: open, make, import or manage"
          onClick={() => setScreen({ kind: 'projects' })}
        >
          <i className="brand-mark" />
          <span className="title">Projects</span>
        </button>
        <ProjectTabs />
      </div>
      <div className="tb-zone center">
        <FormatPicker />
      </div>
      <div className="tb-zone right">
        <button className="tb icon" title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={undo}>
          <Icon d={icons.undo} />
        </button>
        <button className="tb icon" title="Redo (Ctrl+Shift+Z)" disabled={!canRedo} onClick={redo}>
          <Icon d={icons.redo} />
        </button>
        <span className="tb-div" />
        <SaveLabel />
        <MenuButton
          className="tb icon"
          label={
            <svg viewBox="0 0 16 16" aria-hidden>
              <circle cx="3.5" cy="8" r="1" />
              <circle cx="8" cy="8" r="1" />
              <circle cx="12.5" cy="8" r="1" />
            </svg>
          }
          items={[
            { label: 'Versions…', description: 'save one or go back', onClick: () => setScreen({ kind: 'versions' }) },
            { label: 'Export project file…', description: 'a copy to share or keep', onClick: save },
            { label: 'Keyboard shortcuts', description: '?', onClick: () => setView({ help: true }) },
          ]}
        />
        <button className="tb prominent" onClick={() => setRenderSheetOpen(true)}>
          <Icon d={icons.render} /> Render
        </button>
        <button
          className={'tb icon' + (showInspector ? ' on' : '')}
          title="Show or hide the inspector"
          onClick={() => setView({ showInspector: !showInspector })}
        >
          <Icon d={icons.sideR} />
        </button>
      </div>
      {renderSheetOpen && <RenderSheet onClose={() => setRenderSheetOpen(false)} />}
    </div>
  );
}
