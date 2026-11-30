import { studio, currentProject, findKey, type KeyDragBase } from '../../store.ts';
import { paramSpec } from '../../model/project.ts';
import { fmtBar } from '../../model/song.ts';
import { formatValue } from './labels.ts';
import { followPointer } from './pointer.ts';
import type { ClientPoint, NumFn } from './layout.ts';

export const addsToSelection = (e: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }) =>
  e.shiftKey || e.ctrlKey || e.metaKey;

export const keysForClick = (selectedIds: string[], id: string, add: boolean) =>
  selectedIds.includes(id) && !add ? selectedIds : add ? [...new Set([...selectedIds, id])] : [id];

export function startKeyDrag(
  e: ClientPoint,
  ids: string[],
  valuePath: string | null,
  toX: NumFn,
  valuePerPx: number,
  onEnd?: () => void,
) {
  const project = currentProject();
  const base: KeyDragBase[] = [];
  for (const path in project.anim)
    for (const k of project.anim[path]) if (ids.includes(k.id)) base.push({ id: k.id, t: k.t, v: k.v });
  const x0 = e.clientX;
  const y0 = e.clientY;
  const pxPerBar = toX(1) - toX(0);
  const tag = 'kd' + x0 + y0;
  const move = (ev: PointerEvent) => {
    let dx = ev.clientX - x0;
    let dy = ev.clientY - y0;
    if (ev.shiftKey) {
      if (Math.abs(dx) > Math.abs(dy)) dy = 0;
      else dx = 0;
    }
    if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
    const store = studio();
    store.dragKeys(base, dx / pxPerBar, valuePerPx ? -dy * valuePerPx : 0, valuePath, tag, ev.altKey ? 'off' : null);
    const found = findKey(currentProject(), base[0].id);
    if (found) {
      const spec = paramSpec(found.path);
      const dT = found.k.t - base[0].t;
      const dV = found.k.v - base[0].v;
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
