import { useRef, useState } from 'react';
import { useStudio, useProject } from '../store.ts';
import { Segmented, Icon, I } from './controls.tsx';
import { VARIANTS, sanitize } from '../model/project.ts';
import { RenderSheet } from './RenderSheet.tsx';
import type { Project } from '../model/types.ts';
import { errMsg } from '../util.ts';

/* file I/O lives outside the component (plain async code; React Compiler only optimizes render logic) */
async function openProjectFile(
  f: File,
  mediaIds: string[],
  replace: (p: Project) => void,
  setStatus: (s: string) => void,
) {
  try {
    const p = sanitize(JSON.parse(await f.text()), mediaIds);
    if (!p) throw new Error('not a studio v3 project');
    replace(p);
    setStatus(`Opened ${f.name}. Undo brings the previous project back.`);
  } catch (e) {
    setStatus('Could not open: ' + errMsg(e));
  }
}
export default function Toolbar() {
  const view = useStudio(s => s.view),
    setView = useStudio(s => s.setView),
    P = useProject(p => p),
    media = useStudio(s => s.media);
  const undo = useStudio(s => s.undo),
    redo = useStudio(s => s.redo),
    canUndo = useStudio(s => s.past.length > 0),
    canRedo = useStudio(s => s.future.length > 0);
  const setVariantProject = useStudio(s => s.setVariantProject),
    replace = useStudio(s => s.replace),
    setStatus = useStudio(s => s.setStatus);
  const [sheet, setSheet] = useState(false),
    file = useRef<HTMLInputElement>(null);
  const save = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(P, null, 1)], { type: 'application/json' }));
    a.download = `${P.variant}-project.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setStatus(`Saved ${P.variant}-project.json to your downloads.`);
  };
  const load = (f: File) =>
    openProjectFile(
      f,
      media.map(m => m.id),
      replace,
      setStatus,
    );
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
        <div className="title">{VARIANTS[P.variant].title}</div>
        <div className="sub">John Summit · particle film · studio 3</div>
      </div>
      <span style={{ width: 14 }} />
      <Segmented
        value={P.variant}
        options={{ wyhi: 'Where Your Heart Is', experts: 'Experts Only' }}
        onChange={v =>
          setVariantProject(
            v,
            media.map(m => m.id),
          )
        }
      />
      <span className="spacer" />
      <button className="tb" title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={undo}>
        <Icon d={I.undo} />
      </button>
      <button className="tb" title="Redo (Ctrl+Shift+Z)" disabled={!canRedo} onClick={redo}>
        <Icon d={I.redo} />
      </button>
      <span style={{ width: 6 }} />
      <button className="tb" title="Open a project file" onClick={() => file.current?.click()}>
        Open…
      </button>
      <button className="tb" title="Save the project as a file" onClick={save}>
        Save
      </button>
      <input
        ref={file}
        type="file"
        accept=".json"
        hidden
        onChange={e => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) load(f);
        }}
      />
      <button className="tb prominent" onClick={() => setSheet(true)}>
        <Icon d={I.render} /> Render
      </button>
      <button
        className={'tb' + (view.showInspector ? ' on' : '')}
        title="Inspector"
        onClick={() => setView({ showInspector: !view.showInspector })}
      >
        <Icon d={I.sideR} />
      </button>
      {sheet && <RenderSheet onClose={() => setSheet(false)} />}
    </div>
  );
}
