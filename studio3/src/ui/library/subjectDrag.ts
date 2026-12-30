import type { DragEvent } from 'react';
import { SUBJECT_DRAG_TYPE } from '../../constants.ts';

export function beginSubjectDrag(e: DragEvent, subject: string) {
  e.dataTransfer.setData(SUBJECT_DRAG_TYPE, subject);
  document.body.classList.add('dragging-subject');
}
export const endSubjectDrag = () => document.body.classList.remove('dragging-subject');

export const subjectDrag = (subject: string) => ({
  draggable: true,
  onDragStart: (e: DragEvent) => beginSubjectDrag(e, subject),
  onDragEnd: endSubjectDrag,
});
