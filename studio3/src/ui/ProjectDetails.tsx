import { useState } from 'react';
import { Popover } from '@base-ui/react/popover';
import { setAccent } from '../model/project.ts';
import { SONG } from '../model/song.ts';
import { useProject, useStudio } from '../store.ts';
import { Icon, icons } from './controls/icons.tsx';

export function ProjectDetails() {
  const { name, accent } = useProject(p => p.meta);
  return (
    <Popover.Root>
      <Popover.Trigger className="ptab-tab on" title="The open project: rename it or change its accent">
        <i className="ptab-dot" style={{ background: accent.hex }} />
        <span className="ptab-name">{name}</span>
        <Icon d={icons.chev} size={10} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner className="cmenu-pos" align="start" sideOffset={6}>
          <Popover.Popup className="details">
            <NameField />
            <AccentField key={accent.hex} />
            <div className="details-row">
              <span>Song</span>
              <span className="details-song">{SONG.name}</span>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

function NameField() {
  const saved = useProject(p => p.meta.name);
  const edit = useStudio(s => s.edit);
  const [typed, setTyped] = useState(saved);
  const rename = (text: string) => {
    setTyped(text);
    const name = text.trim();
    if (!name) return;
    edit(p => {
      p.meta.name = name;
    }, 'meta.name');
  };
  return (
    <label className="details-row">
      <span>Name</span>
      <input className="num home-text" value={typed} onChange={e => rename(e.target.value)} />
    </label>
  );
}

function AccentField() {
  const accent = useProject(p => p.meta.accent.hex);
  const edit = useStudio(s => s.edit);
  return (
    <label className="details-row">
      <span>Accent</span>
      <input
        type="color"
        className="well"
        defaultValue={accent}
        ref={input => {
          const commit = () => {
            if (input) edit(p => setAccent(p, input.value));
          };
          input?.addEventListener('change', commit);
          return () => input?.removeEventListener('change', commit);
        }}
      />
    </label>
  );
}
