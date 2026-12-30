import type { MouseEvent, PointerEvent } from 'react';
import { studio } from '../../store.ts';
import { clickKey, startKeyDrag } from './key-drag.ts';
import { keyMenu } from './key-menu.ts';
import { useTimeline } from './timeline-context.ts';
import { selectedKeyIds } from './use-timeline-state.ts';

interface ValueDrag {
  valuePerPx: number;
  onStart?: () => void;
  onEnd?: () => void;
}

export function useKeyActions(path: string) {
  const { axisRef, openMenu } = useTimeline();
  return {
    press: (event: PointerEvent, id: string, valueDrag?: ValueDrag) => {
      if (event.button !== 0) return;
      event.stopPropagation();
      const click = clickKey(selectedKeyIds(), id, event);
      studio().selectKeys(click.ids, path);
      if (!click.drag) return;
      valueDrag?.onStart?.();
      startKeyDrag({
        event,
        ids: click.ids,
        anchorId: id,
        valuePath: valueDrag ? path : null,
        pxPerBar: axisRef.current.pxPerBar,
        valuePerPx: valueDrag?.valuePerPx ?? 0,
        onEnd: valueDrag?.onEnd,
      });
    },
    openKeyMenu: (event: MouseEvent, id: string) => {
      event.preventDefault();
      event.stopPropagation();
      const selected = selectedKeyIds();
      const ids = selected.includes(id) ? selected : [id];
      studio().selectKeys(ids, path);
      openMenu(event.clientX, event.clientY, keyMenu(ids, id));
    },
  };
}
