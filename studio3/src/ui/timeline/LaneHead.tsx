/* A lane's header in the pinned track-header column: its name, a short meta line, and the how-to as a tooltip.
   It sits in the lane (so it scrolls vertically with it) but sticks to the left edge, over the lane's own content,
   and keeps pointer events to itself so clicking a name never scrubs or adds a key. */
import type { ReactNode, SyntheticEvent } from 'react';

const swallow = (e: SyntheticEvent) => e.stopPropagation();

export function LaneHead({
  title,
  meta,
  hint,
  tone,
  children,
}: {
  title: ReactNode;
  meta?: ReactNode;
  hint?: string;
  /** a colour cue for the lane kind: image, audio, anim, graph, air, emitter */
  tone?: string;
  children?: ReactNode;
}) {
  return (
    <div className="lane-name">
      <div
        className={'lh' + (tone ? ' ' + tone : '')}
        title={hint}
        onPointerDown={swallow}
        onDoubleClick={swallow}
        onContextMenu={e => {
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        <b>{title}</b>
        {meta != null && <small>{meta}</small>}
        {children}
      </div>
    </div>
  );
}
