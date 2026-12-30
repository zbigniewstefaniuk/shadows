import { useRef, useState, type DragEvent } from 'react';
import { BLANK_IMAGE, MEDIA_BOX_DRAG_TYPE } from '../../constants.ts';
import type { Box } from '../timeline/layout.ts';
import { beginSubjectDrag, endSubjectDrag } from './subject-drag.ts';

type PickGesture = { kind: 'idle' } | { kind: 'boxing'; box: Box } | { kind: 'carrying'; mediaId: string };

interface BoxStart {
  x: number;
  y: number;
  tileId: string | null;
  pickedBefore: string[];
  keeps: string[];
}

const IDLE: PickGesture = { kind: 'idle' };
const blankImage = new Image();
blankImage.src = BLANK_IMAGE;

export const addsToPicked = (e: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }) =>
  e.ctrlKey || e.metaKey || e.shiftKey;

const tileIdAt = (target: EventTarget) =>
  target instanceof Element ? (target.closest<HTMLElement>('[data-media]')?.dataset.media ?? null) : null;

function pointIn(e: DragEvent<HTMLElement>) {
  const panel = e.currentTarget.getBoundingClientRect();
  return { x: e.clientX - panel.left, y: e.clientY - panel.top };
}

function tilesTouching(panel: HTMLElement, box: Box): string[] {
  const origin = panel.getBoundingClientRect();
  const left = origin.left + Math.min(box.x0, box.x1);
  const right = origin.left + Math.max(box.x0, box.x1);
  const top = origin.top + Math.min(box.y0, box.y1);
  const bottom = origin.top + Math.max(box.y0, box.y1);
  return [...panel.querySelectorAll<HTMLElement>('[data-media]')].flatMap(tile => {
    const area = tile.getBoundingClientRect();
    const touches = area.left < right && area.right > left && area.top < bottom && area.bottom > top;
    return touches && tile.dataset.media ? [tile.dataset.media] : [];
  });
}

const staysInLibrary = (e: DragEvent<HTMLElement>) =>
  e.relatedTarget instanceof Node && e.currentTarget.closest('.library')?.contains(e.relatedTarget) === true;

export function useMediaPicking() {
  const [picked, setPicked] = useState<string[]>([]);
  const [gesture, setGesture] = useState<PickGesture>(IDLE);
  const boxStart = useRef<BoxStart | null>(null);

  const stretchBox = (e: DragEvent<HTMLElement>) => {
    const start = boxStart.current;
    if (!start) return;
    e.preventDefault();
    const { x, y } = pointIn(e);
    const box = { x0: start.x, y0: start.y, x1: x, y1: y };
    setGesture({ kind: 'boxing', box });
    setPicked([...new Set([...start.keeps, ...tilesTouching(e.currentTarget, box)])]);
  };

  return {
    picked,
    gesture,
    clear: () => setPicked([]),
    toggle: (id: string) => setPicked(ids => (ids.includes(id) ? ids.filter(other => other !== id) : [...ids, id])),
    boxHandlers: {
      onDragStart(e: DragEvent<HTMLElement>) {
        const tileId = tileIdAt(e.target);
        if (tileId) beginSubjectDrag(e, tileId);
        else e.dataTransfer.setData(MEDIA_BOX_DRAG_TYPE, MEDIA_BOX_DRAG_TYPE);
        e.dataTransfer.setDragImage(blankImage, 0, 0);
        boxStart.current = { ...pointIn(e), tileId, pickedBefore: picked, keeps: addsToPicked(e) ? picked : [] };
      },
      onDragEnter: stretchBox,
      onDragOver: stretchBox,
      onDragLeave(e: DragEvent<HTMLElement>) {
        const start = boxStart.current;
        if (!start?.tileId || staysInLibrary(e)) return;
        setGesture({ kind: 'carrying', mediaId: start.tileId });
        setPicked(start.pickedBefore);
      },
      onDrop(e: DragEvent<HTMLElement>) {
        if (boxStart.current) e.preventDefault();
      },
      onDragEnd(e: DragEvent<HTMLElement>) {
        endSubjectDrag();
        boxStart.current = null;
        setGesture(IDLE);
        e.currentTarget.focus({ preventScroll: true });
      },
    },
  };
}
