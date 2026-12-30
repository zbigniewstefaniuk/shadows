import type { ReactNode, SyntheticEvent } from 'react';
import type { LaneFold } from '../../store.ts';

const swallow = (e: SyntheticEvent) => e.stopPropagation();

export function LaneHead({
  title,
  meta,
  hint,
  tone,
  fold,
  children,
}: {
  title: ReactNode;
  meta?: ReactNode;
  hint?: string;
  tone?: string;
  fold?: { state: LaneFold; toggle: () => void };
  children?: ReactNode;
}) {
  return (
    <div className="lane-name">
      <div
        className={'lh' + (tone ? ' ' + tone : '') + (fold ? ' toggle' : '')}
        title={hint}
        onClick={fold?.toggle}
        onPointerDown={swallow}
        onDoubleClick={swallow}
        onContextMenu={e => {
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        <b>
          {fold && (
            <svg className={'lh-chev' + (fold.state === 'open' ? ' open' : '')} viewBox="0 0 10 10" aria-hidden>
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
