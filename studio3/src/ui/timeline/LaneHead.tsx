import type { ReactNode, SyntheticEvent } from 'react';

const swallow = (e: SyntheticEvent) => e.stopPropagation();

export function LaneHead({
  title,
  meta,
  hint,
  tone,
  open,
  onToggle,
  children,
}: {
  title: ReactNode;
  meta?: ReactNode;
  hint?: string;
  tone?: string;
  open?: boolean;
  onToggle?: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="lane-name">
      <div
        className={'lh' + (tone ? ' ' + tone : '') + (onToggle ? ' toggle' : '')}
        title={hint}
        onClick={onToggle}
        onPointerDown={swallow}
        onDoubleClick={swallow}
        onContextMenu={e => {
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        <b>
          {onToggle && (
            <svg className={'lh-chev' + (open ? ' open' : '')} viewBox="0 0 10 10" aria-hidden>
              <path d="M3.5 2l3 3-3 3" />
            </svg>
          )}
          {title}
        </b>
        {meta != null && <small>{meta}</small>}
        {children}
      </div>
    </div>
  );
}
