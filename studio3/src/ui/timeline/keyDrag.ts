import { studio, currentProject, findKey, type KeyDragBase } from '../../store.ts';
import { paramSpec } from '../../model/project.ts';
import type { Snapped } from '../../model/snapping.ts';
import { BEATS_PER_BAR, fmtBar } from '../../model/song.ts';
import { DRAG_START_DISTANCE } from '../../constants.ts';
import { formatValue } from './labels.ts';
import { followPointer, scrollDrift } from './pointer.ts';
import { createSnapper } from './snapping.ts';
import type { ClientPoint } from './layout.ts';

interface Modifiers {
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
}

export interface KeyClick {
  readonly ids: string[];
  readonly drag: boolean;
}

export const addsToSelection = (e: Modifiers) => e.shiftKey || e.ctrlKey || e.metaKey;

export function clickKey(selectedIds: string[], id: string, e: Modifiers): KeyClick {
  const selected = selectedIds.includes(id);
  if (e.ctrlKey || e.metaKey)
    return selected
      ? { ids: selectedIds.filter(other => other !== id), drag: false }
      : { ids: [...selectedIds, id], drag: true };
  if (e.shiftKey) return { ids: selected ? selectedIds : [...selectedIds, id], drag: true };
  return { ids: selected ? selectedIds : [id], drag: true };
}

interface KeyDragOptions {
  event: ClientPoint;
  ids: string[];
  anchorId: string;
  valuePath: string | null;
  pxPerBar: number;
  valuePerPx: number;
  onEnd?: () => void;
}

export function startKeyDrag({ event, ids, anchorId, valuePath, pxPerBar, valuePerPx, onEnd }: KeyDragOptions) {
  const project = currentProject();
  const base: KeyDragBase[] = [];
  for (const path in project.anim)
    for (const k of project.anim[path]) if (ids.includes(k.id)) base.push({ id: k.id, t: k.t, v: k.v });
  const anchor = base.find(entry => entry.id === anchorId) ?? base[0];
  if (!anchor) return;
  const x0 = event.clientX;
  const y0 = event.clientY;
  const drift = scrollDrift();
  const snap = createSnapper(ids, pxPerBar);
  const tag = 'kd' + x0 + y0;
  let moved = false;
  const move = (ev: PointerEvent) => {
    let dx = ev.clientX - x0 + drift();
    let dy = ev.clientY - y0;
    if (ev.shiftKey) {
      if (Math.abs(dx) > Math.abs(dy)) dy = 0;
      else dx = 0;
    }
    if (!moved && Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
    moved = true;
    const store = studio();
    const keepsTime = !ev.altKey && Math.abs(dx) < DRAG_START_DISTANCE;
    const { bar, target }: Snapped = keepsTime ? { bar: anchor.t } : snap(anchor.t + dx / pxPerBar, ev);
    store.dragKeys(base, bar - anchor.t, valuePerPx ? -dy * valuePerPx : 0, valuePath, tag);
    const found = findKey(currentProject(), anchor.id);
    if (!found) return;
    const spec = paramSpec(found.path);
    const dT = found.k.t - anchor.t;
    const dV = found.k.v - anchor.v;
    store.setDrag({
      x: ev.clientX,
      y: ev.clientY,
      title: `${spec ? spec.label : found.path}${base.length > 1 ? ` + ${base.length - 1} more` : ''}`,
      text: `bar ${fmtBar(found.k.t)} · ${formatValue(found.k.v, spec)}`,
      delta: `Δ ${dT >= 0 ? '+' : ''}${(dT * BEATS_PER_BAR).toFixed(2)} beats${Math.abs(dV) > 1e-9 ? ` · ${dV >= 0 ? '+' : ''}${formatValue(dV, spec)}` : ''}`,
      snappedTo: target,
    });
  };
  followPointer(move, () => {
    if (moved) studio().settleKeys(ids, tag);
    studio().setDrag(null);
    if (onEnd) onEnd();
  });
}
