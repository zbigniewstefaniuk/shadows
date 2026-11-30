import { useRef, useState } from 'react';
import { useStudio, useProject } from '../store.ts';
import { Segmented } from './controls/Segmented.tsx';
import { Icon, I } from './controls/icons.tsx';
import { VARIANTS, sanitize } from '../model/project.ts';
import { RenderSheet } from './RenderSheet.tsx';
import { FormatPicker } from './FormatPicker.tsx';
import { MenuButton } from './controls/MenuButton.tsx';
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
    setStatus(`Exported ${project.variant}-project.json to your downloads.`);
  };
  return (
    <div className="toolbar">
      <div className="tb-zone left">
        <button
          className={'tb icon' + (view.showLibrary ? ' on' : '')}
          title="Show or hide the library"
          onClick={() => setView({ showLibrary: !view.showLibrary })}
        >
          <Icon d={I.side} />
        </button>
        <div className="brand">
          <i className="brand-mark" />
          <div>
            <div className="title">{VARIANTS[project.variant].title}</div>
            <div className="sub">Particle film studio</div>
          </div>
        </div>
        <Segmented
          small
          value={project.variant}
          options={{ wyhi: 'Where Your Heart Is', experts: 'Experts Only' }}
          onChange={v => setVariantProject(v, mediaIds())}
        />
      </div>
      <div className="tb-zone center">
        <FormatPicker />
      </div>
      <div className="tb-zone right">
        <button className="tb icon" title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={undo}>
          <Icon d={I.undo} />
        </button>
        <button className="tb icon" title="Redo (Ctrl+Shift+Z)" disabled={!canRedo} onClick={redo}>
          <Icon d={I.redo} />
        </button>
        <span className="tb-div" />
        <span className="saved" title="Every change is saved in this browser as you work">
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
            { label: 'Open project file…', onClick: () => fileInput.current?.click() },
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
            if (file) void openProjectFile(file, mediaIds(), replace, setStatus);
          }}
        />
        <button className="tb prominent" onClick={() => setRenderSheetOpen(true)}>
          <Icon d={I.render} /> Render
        </button>
        <button
          className={'tb icon' + (view.showInspector ? ' on' : '')}
          title="Show or hide the inspector"
          onClick={() => setView({ showInspector: !view.showInspector })}
        >
          <Icon d={I.sideR} />
        </button>
      </div>
      {renderSheetOpen && <RenderSheet onClose={() => setRenderSheetOpen(false)} />}
    </div>
  );
}
