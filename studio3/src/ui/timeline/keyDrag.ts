/* selecting and dragging keyframes (shared by the overview, graph and air lanes) */
import { studio, currentProject, findKey, type KeyDragBase } from '../../store.ts';
import { paramSpec } from '../../model/project.ts';
import { fmtBar } from '../../model/song.ts';
import { formatValue } from './labels.ts';
import { followPointer } from './pointer.ts';
import type { ClientPoint, NumFn } from './layout.ts';

/** Shift, Ctrl or Cmd held: the click adds to the key selection */
export const addsToSelection = (e: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }) =>
  e.shiftKey || e.ctrlKey || e.metaKey;

/** the keys a click on key `id` selects and drags: the whole selection if it holds the key, plus the key when adding */
export const keysForClick = (selectedIds: string[], id: string, add: boolean) =>
  selectedIds.includes(id) && !add ? selectedIds : add ? [...new Set([...selectedIds, id])] : [id];

/* drag a set of keys: time from dx, value from dy (only keys of valuePath); Shift locks the axis, Alt disables snapping */
export function startKeyDrag(
  e: ClientPoint,
  ids: string[],
  valuePath: string | null,
  toX: NumFn,
  valuePerPx: number,
  onEnd?: () => void,
) {
  const project = currentProject(),
    base: KeyDragBase[] = [];
  for (const path in project.anim)
    for (const k of project.anim[path]) if (ids.includes(k.id)) base.push({ id: k.id, t: k.t, v: k.v });
  const x0 = e.clientX,
    y0 = e.clientY,
    pxPerBar = toX(1) - toX(0),
    tag = 'kd' + x0 + y0;
  const move = (ev: PointerEvent) => {
    let dx = ev.clientX - x0,
      dy = ev.clientY - y0;
    if (ev.shiftKey) {
      if (Math.abs(dx) > Math.abs(dy)) dy = 0;
      else dx = 0;
    }
    if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
    const store = studio();
    store.dragKeys(base, dx / pxPerBar, valuePerPx ? -dy * valuePerPx : 0, valuePath, tag, ev.altKey ? 'off' : null);
    /* live readout of the key under the pointer: parameter, bar, value and the change since the drag started */
    const found = findKey(currentProject(), base[0].id);
    if (found) {
      const spec = paramSpec(found.path),
        dT = found.k.t - base[0].t,
        dV = found.k.v - base[0].v;
      store.setDrag({
        x: ev.clientX,
        y: ev.clientY,
        title: `${spec ? spec.label : found.path}${base.length > 1 ? ` + ${base.length - 1} more` : ''}`,
        text: `bar ${fmtBar(found.k.t)} · ${formatValue(found.k.v, spec)}`,
        delta: `Δ ${dT >= 0 ? '+' : ''}${(dT * 4).toFixed(2)} beats${Math.abs(dV) > 1e-9 ? ` · ${dV >= 0 ? '+' : ''}${formatValue(dV, spec)}` : ''}`,
      });
    }
  };
  followPointer(move, () => {
    studio().setDrag(null);
    if (onEnd) onEnd();
  });
}
