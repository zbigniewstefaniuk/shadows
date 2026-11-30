/* Viewer overlay: the selected emitter's position as a handle you can drag in the picture.
   Drag = move across the screen at the same depth; Shift-drag = push it away from / toward the camera.
   Keyframed positions get a key at the playhead (like any other parameter edit). */
import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';
import { useStudio, usePlay, useProject, playState } from '../store.ts';
import { RT } from '../runtime.ts';
import { camMats } from '../engine/frame.ts';
import { barT } from '../model/song.ts';

type V3 = [number, number, number];
/** clip-space position of a world point (column-major matrix) */
const project = (M: Float32Array, p: V3) => {
  const o = [0, 0, 0, 0];
  for (let i = 0; i < 4; i++) o[i] = M[i] * p[0] + M[4 + i] * p[1] + M[8 + i] * p[2] + M[12 + i];
  return o;
};
/** inverse of a column-major 4×4 (cofactors); null when singular */
function inv4(m: Float32Array): Float64Array | null {
  const o = new Float64Array(16);
  o[0] =
    m[5] * m[10] * m[15] -
    m[5] * m[11] * m[14] -
    m[9] * m[6] * m[15] +
    m[9] * m[7] * m[14] +
    m[13] * m[6] * m[11] -
    m[13] * m[7] * m[10];
  o[4] =
    -m[4] * m[10] * m[15] +
    m[4] * m[11] * m[14] +
    m[8] * m[6] * m[15] -
    m[8] * m[7] * m[14] -
    m[12] * m[6] * m[11] +
    m[12] * m[7] * m[10];
  o[8] =
    m[4] * m[9] * m[15] -
    m[4] * m[11] * m[13] -
    m[8] * m[5] * m[15] +
    m[8] * m[7] * m[13] +
    m[12] * m[5] * m[11] -
    m[12] * m[7] * m[9];
  o[12] =
    -m[4] * m[9] * m[14] +
    m[4] * m[10] * m[13] +
    m[8] * m[5] * m[14] -
    m[8] * m[6] * m[13] -
    m[12] * m[5] * m[10] +
    m[12] * m[6] * m[9];
  o[1] =
    -m[1] * m[10] * m[15] +
    m[1] * m[11] * m[14] +
    m[9] * m[2] * m[15] -
    m[9] * m[3] * m[14] -
    m[13] * m[2] * m[11] +
    m[13] * m[3] * m[10];
  o[5] =
    m[0] * m[10] * m[15] -
    m[0] * m[11] * m[14] -
    m[8] * m[2] * m[15] +
    m[8] * m[3] * m[14] +
    m[12] * m[2] * m[11] -
    m[12] * m[3] * m[10];
  o[9] =
    -m[0] * m[9] * m[15] +
    m[0] * m[11] * m[13] +
    m[8] * m[1] * m[15] -
    m[8] * m[3] * m[13] -
    m[12] * m[1] * m[11] +
    m[12] * m[3] * m[9];
  o[13] =
    m[0] * m[9] * m[14] -
    m[0] * m[10] * m[13] -
    m[8] * m[1] * m[14] +
    m[8] * m[2] * m[13] +
    m[12] * m[1] * m[10] -
    m[12] * m[2] * m[9];
  o[2] =
    m[1] * m[6] * m[15] -
    m[1] * m[7] * m[14] -
    m[5] * m[2] * m[15] +
    m[5] * m[3] * m[14] +
    m[13] * m[2] * m[7] -
    m[13] * m[3] * m[6];
  o[6] =
    -m[0] * m[6] * m[15] +
    m[0] * m[7] * m[14] +
    m[4] * m[2] * m[15] -
    m[4] * m[3] * m[14] -
    m[12] * m[2] * m[7] +
    m[12] * m[3] * m[6];
  o[10] =
    m[0] * m[5] * m[15] -
    m[0] * m[7] * m[13] -
    m[4] * m[1] * m[15] +
    m[4] * m[3] * m[13] +
    m[12] * m[1] * m[7] -
    m[12] * m[3] * m[5];
  o[14] =
    -m[0] * m[5] * m[14] +
    m[0] * m[6] * m[13] +
    m[4] * m[1] * m[14] -
    m[4] * m[2] * m[13] -
    m[12] * m[1] * m[6] +
    m[12] * m[2] * m[5];
  o[3] =
    -m[1] * m[6] * m[11] +
    m[1] * m[7] * m[10] +
    m[5] * m[2] * m[11] -
    m[5] * m[3] * m[10] -
    m[9] * m[2] * m[7] +
    m[9] * m[3] * m[6];
  o[7] =
    m[0] * m[6] * m[11] -
    m[0] * m[7] * m[10] -
    m[4] * m[2] * m[11] +
    m[4] * m[3] * m[10] +
    m[8] * m[2] * m[7] -
    m[8] * m[3] * m[6];
  o[11] =
    -m[0] * m[5] * m[11] +
    m[0] * m[7] * m[9] +
    m[4] * m[1] * m[11] -
    m[4] * m[3] * m[9] -
    m[8] * m[1] * m[7] +
    m[8] * m[3] * m[5];
  o[15] =
    m[0] * m[5] * m[10] -
    m[0] * m[6] * m[9] -
    m[4] * m[1] * m[10] +
    m[4] * m[2] * m[9] +
    m[8] * m[1] * m[6] -
    m[8] * m[2] * m[5];
  const det = m[0] * o[0] + m[1] * o[4] + m[2] * o[8] + m[3] * o[12];
  if (Math.abs(det) < 1e-12) return null;
  for (let i = 0; i < 16; i++) o[i] /= det;
  return o;
}
/** the camera at t for a canvas of w × h pixels */
const camAt = (w: number, h: number, t: number) => (RT.C ? camMats(RT.C, t, w, h) : null);

/** the canvas inside the stage: CSS box (x, y, w, h) and its pixel size (pw, ph) */
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  pw: number;
  ph: number;
}
interface Drag {
  id: number;
  x0: number;
  y0: number;
  p0: V3;
  t: number;
  ndcZ: number;
}

export function EmitterHandle({ canvasRef }: { canvasRef: RefObject<HTMLCanvasElement | null> }) {
  const sel = useStudio(s => s.selection),
    id = sel.kind === 'emitter' ? sel.id : null,
    emitter = useProject(p => (id ? p.emitters.find(e => e.id === id) : undefined)),
    t = usePlay(s => Math.round(s.t * 30) / 30),
    px = useStudio(s => (id ? Number(s.valueAt(`em:${id}.posX`, t)) : 0)),
    py = useStudio(s => (id ? Number(s.valueAt(`em:${id}.posY`, t)) : 0)),
    pz = useStudio(s => (id ? Number(s.valueAt(`em:${id}.posZ`, t)) : 0)),
    setParam = useStudio(s => s.setParam);
  // where the canvas sits inside the stage (CSS px)
  const [box, setBox] = useState<Box | null>(null);
  useEffect(() => {
    const c = canvasRef.current,
      stage = c?.parentElement;
    if (!c || !stage) return;
    const measure = () => {
      const a = c.getBoundingClientRect(),
        b = stage.getBoundingClientRect();
      setBox({ x: a.left - b.left, y: a.top - b.top, w: a.width, h: a.height, pw: c.width, ph: c.height });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(c);
    ro.observe(stage);
    return () => ro.disconnect();
  }, [canvasRef]);
  const drag = useRef<Drag | null>(null);
  const [dragging, setDragging] = useState(false);

  if (!emitter || !box || emitter.type === 'layer' || emitter.type === 'logo') return null;
  const cm = camAt(box.pw, box.ph, t);
  if (!cm) return null;
  const c = project(cm.VP, [px, py, pz]);
  if (c[3] < 0.06) return null; // behind the camera
  const sx = (c[0] / c[3]) * 0.5 + 0.5,
    sy = 0.5 - (c[1] / c[3]) * 0.5,
    inRange = t >= barT(emitter.start) - 0.05 && t <= barT(emitter.end) + 0.05;

  const write = (p: V3, tSec: number) => {
    const tag = 'emdrag' + emitter.id;
    setParam(`em:${emitter.id}.posX`, Math.round(p[0] * 100) / 100, tSec, tag);
    setParam(`em:${emitter.id}.posY`, Math.round(p[1] * 100) / 100, tSec, tag);
    setParam(`em:${emitter.id}.posZ`, Math.round(p[2] * 100) / 100, tSec, tag);
  };
  const onDown = (ev: PointerEvent<HTMLDivElement>) => {
    ev.stopPropagation();
    ev.currentTarget.setPointerCapture(ev.pointerId);
    drag.current = {
      id: ev.pointerId,
      x0: ev.clientX,
      y0: ev.clientY,
      p0: [px, py, pz],
      t: playState().t,
      ndcZ: c[2] / c[3],
    };
    setDragging(true);
  };
  const onMove = (ev: PointerEvent<HTMLDivElement>) => {
    const d = drag.current,
      cv = canvasRef.current;
    if (!d || !cv) return;
    const m = camAt(cv.width, cv.height, d.t);
    if (!m) return;
    const r = cv.getBoundingClientRect(),
      dx = ev.clientX - d.x0,
      dy = ev.clientY - d.y0;
    if (ev.shiftKey) {
      // depth: along the line from the camera through the emitter (drag down = toward the camera)
      const v: V3 = [d.p0[0] - m.eye[0], d.p0[1] - m.eye[1], d.p0[2] - m.eye[2]],
        len = Math.hypot(v[0], v[1], v[2]) || 1,
        k = (-dy / r.height) * len * 2;
      write([d.p0[0] + (v[0] / len) * k, d.p0[1] + (v[1] / len) * k, d.p0[2] + (v[2] / len) * k], d.t);
      return;
    }
    // across the screen at the emitter's depth: un-project the moved screen point
    const c0 = project(m.VP, d.p0),
      nx = c0[0] / c0[3] + (2 * dx) / r.width,
      ny = c0[1] / c0[3] - (2 * dy) / r.height,
      I = inv4(m.VP);
    if (!I) return;
    const w = [0, 0, 0, 0];
    for (let i = 0; i < 4; i++) w[i] = I[i] * nx + I[4 + i] * ny + I[8 + i] * d.ndcZ + I[12 + i];
    write([w[0] / w[3], w[1] / w[3], w[2] / w[3]], d.t);
  };
  const onUp = () => {
    drag.current = null;
    setDragging(false);
  };
  return (
    <div
      className={'emh' + (dragging ? ' drag' : '') + (inRange ? '' : ' idle')}
      style={{ left: box.x + sx * box.w, top: box.y + sy * box.h }}
      title={`${emitter.name}: drag to move · Shift-drag to push away / pull closer`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    >
      <i />
      <span>{emitter.name}</span>
    </div>
  );
}
