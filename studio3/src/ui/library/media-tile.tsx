import { useRef, type MouseEvent } from 'react';
import type { JobState, MediaItem } from '../../model/types.ts';
import { useSubjectView } from '../use-subject-view.ts';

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

export type TilePick = 'off' | 'open' | 'picked';

interface MediaTileProps {
  item: MediaItem;
  job: JobState | undefined;
  pick: TilePick;
  onClick: (e: MouseEvent) => void;
  onRename: () => void;
  onMenu: (x: number, y: number) => void;
  onRetryDepth: () => void;
}

export function MediaTile({ item, job, pick, onClick, onRename, onMenu, onRetryDepth }: MediaTileProps) {
  const failed = job === 'error';
  const badge = badgeText(item, job);
  const { problem } = useSubjectView(item.id);
  const videoRef = useRef<HTMLVideoElement>(null);
  const skim = (x: number, el: HTMLElement) => {
    const v = videoRef.current;
    if (!v || !Number.isFinite(v.duration)) return;
    const r = el.getBoundingClientRect();
    v.currentTime = Math.max(0, Math.min(1, (x - r.left) / r.width)) * v.duration;
  };
  return (
    <div
      className={'tile' + (pick === 'picked' ? ' on' : '')}
      data-media={item.id}
      draggable
      onPointerMove={item.type === 'video' ? e => skim(e.clientX, e.currentTarget) : undefined}
      onPointerLeave={
        item.type === 'video'
          ? () => {
              if (videoRef.current) videoRef.current.currentTime = 1;
            }
          : undefined
      }
      onClick={onClick}
      onContextMenu={e => {
        e.preventDefault();
        onMenu(e.clientX, e.clientY);
      }}
      title={`${item.label}\nClick: put on screen in the selected clip · drag onto a clip, or to its edge for a new clip · drag across pictures or Ctrl-click: select several · ⋯ or right-click: insert, rename, remove`}
    >
      <button
        className="tile-more"
        title="Rename, make the AI depth again, remove…"
        onClick={e => {
          e.stopPropagation();
          const r = e.currentTarget.getBoundingClientRect();
          onMenu(r.left, r.bottom + 2);
        }}
      >
        ⋯
      </button>
      {item.type === 'photo' ? (
        <img src={'/' + item.src} alt="" loading="lazy" />
      ) : (
        <video ref={videoRef} src={'/' + item.src + '#t=1'} muted preload="metadata" />
      )}
      {problem && (
        <span className="badge warn unreadable" title={problem}>
          can’t be read
        </span>
      )}
      {badge && !problem && (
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
      <div
        className="cap"
        title="Double-click to rename"
        onClick={e => {
          if (pick === 'off') e.stopPropagation();
        }}
        onDoubleClick={pick === 'off' ? onRename : undefined}
      >
        {item.label}
      </div>
    </div>
  );
}
