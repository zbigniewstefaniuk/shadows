/* the rubber band drawn while box-selecting keys */
import type { Box } from './layout.ts';

export function SelectionBox({ box }: { box: Box }) {
  return (
    <div
      className="boxsel"
      style={{
        left: Math.min(box.x0, box.x1),
        top: Math.min(box.y0, box.y1),
        width: Math.abs(box.x1 - box.x0),
        height: Math.abs(box.y1 - box.y0),
      }}
    />
  );
}
