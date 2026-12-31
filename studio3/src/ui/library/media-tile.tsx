import type { MouseEvent } from 'react';
import type { JobState, MediaItem } from '../../model/types.ts';
import { MediaThumb } from '../media/media-thumb.tsx';
import { useSubjectView } from '../use-subject-view.ts';

const JOB_LABELS: Partial<Record<JobState, string>> = { queued: 'Depth waits', running: 'Making depth…' };

export type TilePick = 'off' | 'open' | 'picked';

interface MediaTileProps {
  item: MediaItem;
  job: JobState | undefined;
  useCount: number;
  isCurrent: boolean;
  pick: TilePick;
  onClick: (e: MouseEvent) => void;
  onRename: () => void;
  onMenu: (x: number, y: number) => void;
  onRetryDepth: () => void;
}

export function MediaTile(props: MediaTileProps) {
  const { item, job, useCount, isCurrent, pick, onClick, onRename, onMenu, onRetryDepth } = props;
  const { problem } = useSubjectView(item.id);
  const jobLabel = job && JOB_LABELS[job];
  return (
    <div
      className={'tile' + (pick === 'picked' ? ' on' : '') + (isCurrent ? ' now' : '')}
      data-media={item.id}
      draggable
      onClick={onClick}
      onContextMenu={e => {
        e.preventDefault();
        onMenu(e.clientX, e.clientY);
      }}
      title={`${item.label}\nDrag it onto a clip, or to a clip’s edge for a new clip. Drag across pictures or Ctrl-click to select several.`}
    >
      <MediaThumb item={item}>
        {problem && (
          <span className="badge warn" title={problem}>
            Can’t be read
          </span>
        )}
        {!problem && jobLabel && <span className="badge warn">{jobLabel}</span>}
        {!problem && job === 'error' && (
          <button
            className="badge retry"
            title="Making the AI depth failed. Click to try again."
            onClick={e => {
              e.stopPropagation();
              onRetryDepth();
            }}
          >
            Depth failed ↻
          </button>
        )}
        <button
          className="tile-more"
          title="Rename, make the AI depth again, remove…"
          onClick={e => {
            e.stopPropagation();
            const { left, bottom } = e.currentTarget.getBoundingClientRect();
            onMenu(left, bottom + 2);
          }}
        >
          ⋯
        </button>
      </MediaThumb>
      <div
        className="cap"
        title="Double-click to rename"
        onClick={e => {
          if (pick === 'off') e.stopPropagation();
        }}
        onDoubleClick={pick === 'off' ? onRename : undefined}
      >
        <b>{item.label}</b>
        {useCount > 0 && <small>×{useCount}</small>}
      </div>
    </div>
  );
}
