import type { DragEvent } from 'react';
import { SUBJECT_DRAG_TYPE } from '../../constants.ts';

export const subjectDrag = (id: string) => ({
  draggable: true,
  onDragStart: (e: DragEvent) => {
    e.dataTransfer.setData(SUBJECT_DRAG_TYPE, id);
    document.body.classList.add('dragging-subject');
  },
  onDragEnd: () => document.body.classList.remove('dragging-subject'),
});
