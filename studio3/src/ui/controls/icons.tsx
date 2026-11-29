/* The studio's small glyph set: SVG path data, the icon that draws one, and the menu check mark. */
import type { CSSProperties } from 'react';

export const I = {
  // small SF-Symbols-like glyphs
  play: 'M4 2.5v11l9-5.5z',
  pause: 'M4 2.5h3v11H4zM9 2.5h3v11H9z',
  back: 'M3 3h1.6v10H3zM14 3v10L6 8z',
  fwd: 'M11.4 3H13v10h-1.4zM2 3v10l8-5z',
  stepb: 'M12 3v10L5 8zM4 3v10',
  stepf: 'M4 3v10l7-5zM12 3v10',
  undo: 'M6 3L2 7l4 4V8.2c3.5 0 6 .9 7.5 4 .1-4-2.2-6.6-7.5-6.6z',
  redo: 'M10 3l4 4-4 4V8.2c-3.5 0-6 .9-7.5 4C2.4 8.2 4.7 5.6 10 5.6z',
  side: 'M2 3h12v10H2zM3.3 4.3v7.4h3V4.3z',
  sideR: 'M2 3h12v10H2zM9.7 4.3v7.4h3V4.3z',
  plus: 'M7.3 2.5h1.4v4.8h4.8v1.4H8.7v4.8H7.3V8.7H2.5V7.3h4.8z',
  chev: 'M3 5.5l5 5 5-5',
  render: 'M2 4h9v8H2zM12 6.5l3-2v7l-3-2z',
  sparkle: 'M8 1l1.6 4.4L14 7l-4.4 1.6L8 13l-1.6-4.4L2 7l4.4-1.6z',
  shape: 'M8 2l6 6-6 6-6-6z',
};

export const Icon = ({ d, size = 16, style }: { d: string; size?: number; style?: CSSProperties }) => (
  <svg className="icon" viewBox="0 0 16 16" width={size} height={size} style={style}>
    <path d={d} />
  </svg>
);

/** the check mark of a chosen pop-up item or a ticked checkbox */
export const Check = () => (
  <svg viewBox="0 0 12 12" className="chk">
    <path d="M2 6.5l2.5 2.5L10 3.5" />
  </svg>
);
