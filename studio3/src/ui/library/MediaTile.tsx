/* One photo/video tile in the Media tab: thumbnail (videos scrub under the pointer), depth badge and ⋯ menu. */
import { useRef } from 'react';
import type { JobState, MediaItem } from '../../model/types.ts';
import { subjectDrag } from './subjectDrag.ts';

/** the tile badge: the AI depth job's state, else what the item is */
function badgeText(m: MediaItem, job: JobState | undefined) {
  if (job === 'queued') return 'depth queued';
  if (job === 'running') return m.type === 'video' ? 'RGB-D…' : 'depth…';
  if (job === 'error') return 'depth failed ↻';
  if (m.type === 'photo') return m.depth ? '3D' : '';
  return '▶ ' + (m.duration ? m.duration.toFixed(1) + 's' : '') + (m.rgbd ? ' · 3D' : '');
}

function badgeTitle(m: MediaItem, job: JobState | undefined) {
  if (job === 'error') return 'Making the AI depth failed — click to try again';
  if (m.type !== 'video') return m.depth ? 'Has AI depth: particles get real 3D relief' : undefined;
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
  const failed = job === 'error',
    badge = badgeText(item, job),
    videoRef = useRef<HTMLVideoElement>(null);
  /* skim a video tile: the pointer's x picks the frame */
  const skim = (x: number, el: HTMLElement) => {
    const v = videoRef.current;
    if (!v || !Number.isFinite(v.duration)) return;
    const r = el.getBoundingClientRect();
    v.currentTime = Math.max(0, Math.min(1, (x - r.left) / r.width)) * v.duration;
  };
  return (
    <div
      className="tile"
      {...subjectDrag(item.id)}
      onPointerMove={item.type === 'video' ? e => skim(e.clientX, e.currentTarget) : undefined}
      onPointerLeave={
        item.type === 'video'
          ? () => {
              if (videoRef.current) videoRef.current.currentTime = 1;
            }
          : undefined
      }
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
        <video ref={videoRef} src={'/' + item.src + '#t=1'} muted preload="metadata" />
      )}
      {badge && (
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
          {badge}
        </span>
      )}
      <div className="cap">{item.label}</div>
    </div>
  );
}
