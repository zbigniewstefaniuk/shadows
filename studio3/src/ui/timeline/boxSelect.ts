import type { Key } from '../../model/types.ts';
import { followPointer } from './pointer.ts';
import type { Box, ClientPoint, NumFn } from './layout.ts';

export function startBoxSelect({
  from: [x0, y0],
  toLocal,
  setBox,
  onClick,
  onSelect,
}: {
  from: [number, number];
  toLocal: (e: ClientPoint) => [number, number];
  setBox: (box: Box | null) => void;
  onClick: () => void;
  onSelect: (box: Box) => void;
}) {
  let moved = false;
  const move = (ev: PointerEvent) => {
    const [x1, y1] = toLocal(ev);
    if (!moved && Math.hypot(x1 - x0, y1 - y0) < 4) return;
    moved = true;
    setBox({ x0, y0, x1, y1 });
  };
  followPointer(move, ev => {
    setBox(null);
    const [x1, y1] = toLocal(ev);
    if (!moved) {
      onClick();
      return;
    }
    onSelect({ x0, y0, x1, y1 });
  });
}

export function keysInBox(keys: Key[], box: Box, toX: NumFn, toY: NumFn) {
  const ax = Math.min(box.x0, box.x1);
  const bx = Math.max(box.x0, box.x1);
  const ay = Math.min(box.y0, box.y1);
  const by = Math.max(box.y0, box.y1);
  return keys.filter(k => toX(k.t) >= ax && toX(k.t) <= bx && toY(k.v) >= ay && toY(k.v) <= by).map(k => k.id);
}
