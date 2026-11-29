/* A small SVG of the ease curve from a keyframe to the next. */
import type { Interp } from '../../model/types.ts';

/* a tiny picture of the curve between this key and the next, so the ease is visible while you shape it */
export function EasePreview({ o, i, interp }: { o: number; i: number; interp: Interp }) {
  const W = 120,
    H = 44,
    pts: string[] = [];
  for (let s = 0; s <= 1.0001; s += 1 / 40) {
    const x = 6 + s * (W - 12);
    let y: number;
    if (interp === 'hold') y = s < 1 ? 0 : 1;
    else if (interp === 'linear') y = s;
    else {
      const x1 = o,
        x2 = 1 - i;
      let lo = 0,
        hi = 1;
      for (let n = 0; n < 20; n++) {
        const m = (lo + hi) / 2,
          bx = 3 * (1 - m) * (1 - m) * m * x1 + 3 * (1 - m) * m * m * x2 + m * m * m;
        if (bx < s) lo = m;
        else hi = m;
      }
      const m = (lo + hi) / 2;
      y = 3 * (1 - m) * m * m + m * m * m;
    }
    pts.push(`${x.toFixed(1)},${(H - 6 - y * (H - 12)).toFixed(1)}`);
  }
  return (
    <svg className="easeprev" width={W} height={H}>
      <polyline points={pts.join(' ')} />
    </svg>
  );
}
