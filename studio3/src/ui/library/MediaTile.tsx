/* One photo/video tile in the Media tab: thumbnail, depth-job badge and the ⋯ menu button. */
import type { JobState, MediaItem } from '../../model/types.ts';

/** the tile badge: the AI depth job's state, else what the item is */
function badgeText(m: MediaItem, job: JobState | undefined) {
  if (job === 'queued') return 'depth queued';
  if (job === 'running') return m.type === 'video' ? 'RGB-D…' : 'depth…';
  if (job === 'error') return 'depth failed ↻';
  if (m.type === 'photo') return m.id;
  return '▶ ' + (m.duration ? m.duration.toFixed(1) + 's' : '') + (m.rgbd ? ' · 3D' : '');
}

function badgeTitle(m: MediaItem, job: JobState | undefined) {
  if (job === 'error') return 'Making the AI depth failed — click to try again';
  if (m.type !== 'video') return undefined;
  return m.rgbd
    ? 'Has AI depth (RGB-D): particles get real 3D relief'
    : 'No AI depth yet: relief comes from brightness';
}

interface MediaTileProps {
  item: MediaItem;
  job: JobState | undefined;
  onAssign: () => void;
  onRename: () => void;
  onMenu: (x: number, y: number) => void;
  onRetryDepth: () => void;
}

export function MediaTile({ item, job, onAssign, onRename, onMenu, onRetryDepth }: MediaTileProps) {
  const failed = job === 'error';
  return (
    <div
      className="tile"
      draggable
      onDragStart={e => e.dataTransfer.setData('text/x-subject', item.id)}
      onClick={onAssign}
      onDoubleClick={onRename}
      onContextMenu={e => {
        e.preventDefault();
        onMenu(e.clientX, e.clientY);
      }}
      title={`${item.label}\nClick: put on screen in the selected clip · drag onto a clip · ⋯ or right-click: rename, remove`}
    >
      <button
        className="tile-more"
        title="Rename, make the AI depth again, remove…"
        onClick={e => {
          e.stopPropagation();
          const r = e.currentTarget.getBoundingClientRect();
          onMenu(r.left, r.bottom + 2);
        }}
        onDoubleClick={e => e.stopPropagation()}
      >
        ⋯
      </button>
      {item.type === 'photo' ? (
        <img src={'/' + item.src} alt="" loading="lazy" />
      ) : (
        <video src={'/' + item.src + '#t=1'} muted preload="metadata" />
      )}
      <span
        className={'badge' + (job && job !== 'ready' ? ' warn' : '') + (failed ? ' retry' : '')}
        title={badgeTitle(item, job)}
        onClick={
          failed
            ? e => {
                e.stopPropagation();
                onRetryDepth();
              }
            : undefined
        }
      >
        {badgeText(item, job)}
      </span>
      <div className="cap">{item.label}</div>
    </div>
  );
}
