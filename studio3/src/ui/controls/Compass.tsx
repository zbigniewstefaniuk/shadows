/* An SVG dial for the wind direction: drag or click to aim (Shift snaps to 45°), arrow keys nudge (Shift ×15). */
import type { PointerEvent } from 'react';

/* wind direction dial: 0° = toward the camera (bottom), −90° = left, +90° = right, ±180° = away (top) */
export function Compass({
  value,
  onChange,
  size = 76,
}: {
  value: number;
  onChange: (deg: number) => void;
  size?: number;
}) {
  const r = size / 2 - 8,
    a = (value * Math.PI) / 180;
  const degreesAt = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect(),
      dx = e.clientX - box.left - size / 2,
      dy = e.clientY - box.top - size / 2;
    let deg = (Math.atan2(dx, dy) * 180) / Math.PI;
    if (e.shiftKey) deg = Math.round(deg / 45) * 45;
    return Math.round(deg);
  };
  const c = size / 2;
  return (
    <svg
      className="compass"
      width={size}
      height={size}
      role="slider"
      aria-label="Wind direction"
      aria-valuemin={-180}
      aria-valuemax={180}
      aria-valuenow={value}
      tabIndex={0}
      onKeyDown={e => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          let deg = value + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 15 : 1);
          if (deg > 180) deg -= 360;
          if (deg < -180) deg += 360;
          onChange(deg);
        }
      }}
      onPointerDown={e => {
        e.currentTarget.setPointerCapture(e.pointerId);
        onChange(degreesAt(e));
      }}
      onPointerMove={e => {
        if (e.buttons & 1) onChange(degreesAt(e));
      }}
    >
      <circle cx={c} cy={c} r={r} className="ring" />
      {[0, 90, 180, 270].map(d => {
        const s = Math.sin((d * Math.PI) / 180),
          co = Math.cos((d * Math.PI) / 180);
        return (
          <line key={d} x1={c + s * (r - 4)} y1={c + co * (r - 4)} x2={c + s * r} y2={c + co * r} className="tick" />
        );
      })}
      <text x={c} y={size - 1} className="cl">
        cam
      </text>
      <text x={2} y={c + 3} className="cl">
        L
      </text>
      <text x={size - 7} y={c + 3} className="cl">
        R
      </text>
      <line
        x1={c - Math.sin(a) * (r - 10)}
        y1={c - Math.cos(a) * (r - 10)}
        x2={c + Math.sin(a) * (r - 6)}
        y2={c + Math.cos(a) * (r - 6)}
        className="arrow"
      />
      <circle cx={c + Math.sin(a) * (r - 6)} cy={c + Math.cos(a) * (r - 6)} r="3.5" className="head" />
    </svg>
  );
}
