import { useState } from 'react';
import type { Layer } from '../../../model/types.ts';
import { studio, useProject } from '../../../store.ts';
import { Icon, icons } from '../../controls/icons.tsx';
import { useTimeline } from '../timeline-context.ts';
import { LaneHead } from '../lane-head.tsx';

type NameState = 'shown' | 'renaming';

export function LayerHead({ layer }: { layer: Layer }) {
  const { id, name, visibility, clips } = layer;
  const [nameState, setNameState] = useState<NameState>('shown');
  const { openMenu } = useTimeline();
  const count = useProject(p => p.layers.length);
  const index = useProject(p => p.layers.findIndex(each => each.id === id));
  const { showLayer, reorderLayer, renameLayer, deleteLayer } = studio();
  const isShown = visibility === 'shown';
  const showMenu = (x: number, y: number) =>
    openMenu(x, y, [
      { label: 'Rename', shortcut: 'Double-click', onClick: () => setNameState('renaming') },
      { label: 'Move up', disabled: index === count - 1, onClick: () => reorderLayer(id, 1) },
      { label: 'Move down', disabled: index === 0, onClick: () => reorderLayer(id, -1) },
      '-',
      { label: 'Delete layer and its clips', danger: true, onClick: () => deleteLayer(id) },
    ]);
  return (
    <LaneHead
      title={
        nameState === 'renaming' ? (
          <input
            className="layer-name"
            defaultValue={name}
            autoFocus
            aria-label="Layer name"
            onFocus={e => e.currentTarget.select()}
            onKeyDown={e => {
              if (e.key === 'Enter') e.currentTarget.blur();
              if (e.key !== 'Escape') return;
              e.currentTarget.value = name;
              e.currentTarget.blur();
            }}
            onBlur={e => {
              renameLayer(id, e.currentTarget.value);
              setNameState('shown');
            }}
          />
        ) : (
          <span onDoubleClick={() => setNameState('renaming')}>{name}</span>
        )
      }
      tone="layer"
      meta={`${clips.length} ${clips.length === 1 ? 'clip' : 'clips'}${isShown ? '' : ' · hidden'}`}
      hint="Covers everything below it · double-click the name to rename it"
    >
      <span className="layer-tools">
        <button
          className="tb icon small"
          aria-pressed={isShown}
          title={isShown ? 'Hide this layer in the film' : 'Show this layer in the film'}
          onClick={() => showLayer(id, isShown ? 'hidden' : 'shown')}
        >
          <Icon d={isShown ? icons.eye : icons.eyeOff} size={14} />
        </button>
        <button
          className="tb icon small"
          title="Rename, move or delete this layer"
          onClick={e => {
            const box = e.currentTarget.getBoundingClientRect();
            showMenu(box.left, box.bottom + 2);
          }}
        >
          ⋯
        </button>
      </span>
    </LaneHead>
  );
}
