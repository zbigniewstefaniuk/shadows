import type { Interp } from '../../model/types.ts';

export function EasePreview({ o, i, interp }: { o: number; i: number; interp: Interp }) {
  const width = 120;
  const height = 44;
  const pts: string[] = [];
  for (let s = 0; s <= 1.0001; s += 1 / 40) {
    const x = 6 + s * (width - 12);
    let y: number;
    if (interp === 'hold') y = s < 1 ? 0 : 1;
    else if (interp === 'linear') y = s;
    else {
      const x1 = o;
      const x2 = 1 - i;
      let lo = 0;
      let hi = 1;
      for (let n = 0; n < 20; n++) {
        const m = (lo + hi) / 2;
        const bx = 3 * (1 - m) * (1 - m) * m * x1 + 3 * (1 - m) * m * m * x2 + m * m * m;
        if (bx < s) lo = m;
        else hi = m;
      }
      const m = (lo + hi) / 2;
      y = 3 * (1 - m) * m * m + m * m * m;
    }
    pts.push(`${x.toFixed(1)},${(height - 6 - y * (height - 12)).toFixed(1)}`);
  }
  return (
    <svg className="easeprev" width={width} height={height}>
      <polyline points={pts.join(' ')} />
    </svg>
  );
}
