import { useRef, useState } from 'react';
import { useStudio, useProject } from '../store.ts';
import { Segmented } from './controls/Segmented.tsx';
import { Icon, I } from './controls/icons.tsx';
import { VARIANTS, sanitize } from '../model/project.ts';
import { RenderSheet } from './RenderSheet.tsx';
import type { Project } from '../model/types.ts';
import { errMsg } from '../util.ts';

/* file I/O lives outside the component (plain async code; React Compiler only optimizes render logic) */
async function openProjectFile(
  file: File,
  mediaIds: string[],
  replace: (p: Project) => void,
  setStatus: (s: string) => void,
) {
  try {
    const project = sanitize(JSON.parse(await file.text()), mediaIds);
    if (!project) throw new Error('not a studio v3 project');
    replace(project);
    setStatus(`Opened ${file.name}. Undo brings the previous project back.`);
  } catch (e) {
    setStatus('Could not open: ' + errMsg(e));
  }
}
/* top bar: panel toggles, variant switch, undo/redo, open/save and the Render sheet */
export default function Toolbar() {
  const view = useStudio(s => s.view),
    setView = useStudio(s => s.setView),
    project = useProject(p => p),
    media = useStudio(s => s.media);
  const undo = useStudio(s => s.undo),
    redo = useStudio(s => s.redo),
    canUndo = useStudio(s => s.past.length > 0),
    canRedo = useStudio(s => s.future.length > 0);
  const setVariantProject = useStudio(s => s.setVariantProject),
    replace = useStudio(s => s.replace),
    setStatus = useStudio(s => s.setStatus);
  const [renderSheetOpen, setRenderSheetOpen] = useState(false),
    fileInput = useRef<HTMLInputElement>(null);
  const mediaIds = () => media.map(m => m.id);
  const save = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(project, null, 1)], { type: 'application/json' }));
    a.download = `${project.variant}-project.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setStatus(`Saved ${project.variant}-project.json to your downloads.`);
  };
  return (
    <div className="toolbar">
      <button
        className={'tb' + (view.showLibrary ? ' on' : '')}
        title="Library"
        onClick={() => setView({ showLibrary: !view.showLibrary })}
      >
        <Icon d={I.side} />
      </button>
      <div>
        <div className="title">{VARIANTS[project.variant].title}</div>
        <div className="sub">John Summit · particle film · studio 3</div>
      </div>
      <span style={{ width: 14 }} />
      <Segmented
        value={project.variant}
        options={{ wyhi: 'Where Your Heart Is', experts: 'Experts Only' }}
        onChange={v => setVariantProject(v, mediaIds())}
      />
      <span className="spacer" />
      <button className="tb" title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={undo}>
        <Icon d={I.undo} />
      </button>
      <button className="tb" title="Redo (Ctrl+Shift+Z)" disabled={!canRedo} onClick={redo}>
        <Icon d={I.redo} />
      </button>
      <span style={{ width: 6 }} />
      <button className="tb" title="Open a project file" onClick={() => fileInput.current?.click()}>
        Open…
      </button>
      <button className="tb" title="Save the project as a file" onClick={save}>
        Save
      </button>
      <input
        ref={fileInput}
        type="file"
        accept=".json"
        hidden
        onChange={e => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void openProjectFile(file, mediaIds(), replace, setStatus);
        }}
      />
      <button className="tb prominent" onClick={() => setRenderSheetOpen(true)}>
        <Icon d={I.render} /> Render
      </button>
      <button
        className={'tb' + (view.showInspector ? ' on' : '')}
        title="Inspector"
        onClick={() => setView({ showInspector: !view.showInspector })}
      >
        <Icon d={I.sideR} />
      </button>
      {renderSheetOpen && <RenderSheet onClose={() => setRenderSheetOpen(false)} />}
    </div>
  );
}
