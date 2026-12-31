import type { DragEvent } from 'react';
import { SUBJECT_DRAG_TYPE } from '../../constants.ts';

let carried: string | null = null;
export const carriedSubject = () => carried;

export function beginSubjectDrag(e: DragEvent, subject: string) {
  carried = subject;
  e.dataTransfer.setData(SUBJECT_DRAG_TYPE, subject);
  document.body.classList.add('dragging-subject');
}
export function endSubjectDrag() {
  carried = null;
  document.body.classList.remove('dragging-subject');
}

export const subjectDrag = (subject: string) => ({
  draggable: true,
  onDragStart: (e: DragEvent) => beginSubjectDrag(e, subject),
  onDragEnd: endSubjectDrag,
});
