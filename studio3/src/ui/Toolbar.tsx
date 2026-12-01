import { useRef, useState } from 'react';
import { useStudio, useProject, currentProject } from '../store.ts';
import { Icon, icons } from './controls/icons.tsx';
import { RenderSheet } from './RenderSheet.tsx';
import { ProjectsSheet } from './ProjectsSheet.tsx';
import { FormatPicker } from './FormatPicker.tsx';
import { MenuButton } from './controls/MenuButton.tsx';
import { projectFromFile } from '../app/importSaves.ts';
import { createProject, fetchProjects, openProject } from '../store/persistence.ts';
import { APP_NAME } from '../constants.ts';
import { errMsg } from '../util.ts';

async function importProjectFile(file: File, mediaIds: string[], setStatus: (s: string) => void) {
  try {
    const { projects } = await fetchProjects();
    const taken = new Set(projects.map(p => p.name));
    const project = projectFromFile(JSON.parse(await file.text()), mediaIds, taken);
    if (!project) throw new Error('not a studio v3 project');
    setStatus(`Importing ${file.name} as a new project…`);
    await openProject(await createProject(project, []));
  } catch (e) {
    setStatus('Could not import: ' + errMsg(e));
  }
}
export default function Toolbar() {
  const showLibrary = useStudio(s => s.view.showLibrary);
  const showInspector = useStudio(s => s.view.showInspector);
  const setView = useStudio(s => s.setView);
  const meta = useProject(p => p.meta);
  const media = useStudio(s => s.media);
  const undo = useStudio(s => s.undo);
  const redo = useStudio(s => s.redo);
  const canUndo = useStudio(s => s.past.length > 0);
  const canRedo = useStudio(s => s.future.length > 0);
  const setStatus = useStudio(s => s.setStatus);
  const [renderSheetOpen, setRenderSheetOpen] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const mediaIds = () => media.map(m => m.id);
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
        <button className="brand" title="Open, make or manage projects" onClick={() => setProjectsOpen(true)}>
          <i className="brand-mark" />
          <div>
            <div className="title">{meta.name}</div>
            <div className="sub">{APP_NAME} · projects</div>
          </div>
        </button>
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
        <span className="saved" title="Every change is saved on the studio server as you work">
          Saved
        </span>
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
            {
              label: 'Import project file…',
              description: 'as a new project',
              onClick: () => fileInput.current?.click(),
            },
            { label: 'Export project file…', description: 'a copy to share or keep', onClick: save },
            { label: 'Keyboard shortcuts', description: '?', onClick: () => setView({ help: true }) },
          ]}
        />
        <input
          ref={fileInput}
          type="file"
          accept=".json"
          hidden
          onChange={e => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void importProjectFile(file, mediaIds(), setStatus);
          }}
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
      {projectsOpen && <ProjectsSheet onClose={() => setProjectsOpen(false)} />}
    </div>
  );
}
