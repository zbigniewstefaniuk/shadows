import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { useStudio, usePlay, useProject, playState } from '../store.ts';
import { runtime } from '../runtime.ts';
import { camMats } from '../engine/frame.ts';
import { isOnPicture } from '../model/compile-emitters.ts';
import { barT, clamp } from '../model/song.ts';
import { DRAG_START_DISTANCE, EMITTER_HANDLE_MARGIN } from '../constants.ts';

type V3 = [number, number, number];
const insidePicture = (share: number) => clamp(share, EMITTER_HANDLE_MARGIN, 1 - EMITTER_HANDLE_MARGIN);
const project = (matrix: Float32Array, p: V3) => {
  const o = [0, 0, 0, 0];
  for (let i = 0; i < 4; i++) o[i] = matrix[i] * p[0] + matrix[4 + i] * p[1] + matrix[8 + i] * p[2] + matrix[12 + i];
  return o;
};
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
const camAt = (w: number, h: number, t: number) => (runtime.compiled ? camMats(runtime.compiled, t, w, h) : null);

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
  shownX: number;
  shownY: number;
  t: number;
  ndcZ: number;
}

export function EmitterHandle() {
  const sel = useStudio(s => s.selection);
  const id = sel.kind === 'emitter' ? sel.id : null;
  const emitter = useProject(p => (id ? p.emitters.find(e => e.id === id) : undefined));
  const t = usePlay(s => Math.round(s.t * 30) / 30);
  const px = useStudio(s => (id ? Number(s.valueAt(`em:${id}.posX`, t)) : 0));
  const py = useStudio(s => (id ? Number(s.valueAt(`em:${id}.posY`, t)) : 0));
  const pz = useStudio(s => (id ? Number(s.valueAt(`em:${id}.posZ`, t)) : 0));
  const setParam = useStudio(s => s.setParam);
  const [box, setBox] = useState<Box | null>(null);
  useEffect(() => {
    const c = runtime.canvas;
    const stage = c.closest('.stage');
    if (!stage) return;
    const measure = () => {
      const a = c.getBoundingClientRect();
      const b = stage.getBoundingClientRect();
      setBox({ x: a.left - b.left, y: a.top - b.top, w: a.width, h: a.height, pw: c.width, ph: c.height });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(c);
    ro.observe(stage);
    return () => ro.disconnect();
  }, []);
  const drag = useRef<Drag | null>(null);
  const [dragging, setDragging] = useState(false);

  if (!emitter || !box || isOnPicture(emitter)) return null;
  const cm = camAt(box.pw, box.ph, t);
  if (!cm) return null;
  const c = project(cm.viewProjection, [px, py, pz]);
  if (c[3] < 0.06) return null;
  const sx = insidePicture((c[0] / c[3]) * 0.5 + 0.5);
  const sy = insidePicture(0.5 - (c[1] / c[3]) * 0.5);
  const inRange = t >= barT(emitter.start) - 0.05 && t <= barT(emitter.end) + 0.05;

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
      shownX: sx,
      shownY: sy,
      t: playState().t,
      ndcZ: c[2] / c[3],
    };
  };
  const onMove = (ev: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const cv = runtime.canvas;
    const m = camAt(cv.width, cv.height, d.t);
    if (!m) return;
    const r = cv.getBoundingClientRect();
    const dx = ev.clientX - d.x0;
    const dy = ev.clientY - d.y0;
    if (!dragging && Math.hypot(dx, dy) < DRAG_START_DISTANCE) return;
    setDragging(true);
    if (ev.shiftKey) {
      const v: V3 = [d.p0[0] - m.eye[0], d.p0[1] - m.eye[1], d.p0[2] - m.eye[2]];
      const len = Math.hypot(v[0], v[1], v[2]) || 1;
      const k = (-dy / r.height) * len * 2;
      write([d.p0[0] + (v[0] / len) * k, d.p0[1] + (v[1] / len) * k, d.p0[2] + (v[2] / len) * k], d.t);
      return;
    }
    const nx = 2 * (d.shownX + dx / r.width) - 1;
    const ny = 1 - 2 * (d.shownY + dy / r.height);
    const inverseViewProjection = inv4(m.viewProjection);
    if (!inverseViewProjection) return;
    const w = [0, 0, 0, 0];
    for (let i = 0; i < 4; i++)
      w[i] =
        inverseViewProjection[i] * nx +
        inverseViewProjection[4 + i] * ny +
        inverseViewProjection[8 + i] * d.ndcZ +
        inverseViewProjection[12 + i];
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
