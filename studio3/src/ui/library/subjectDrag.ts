/* Dragging a library subject (photo, video, built-in element) onto the timeline: the drag data, and a page-wide
   class while it lasts so the image track can show where it may go. */
import type { DragEvent } from 'react';

export const subjectDrag = (id: string) => ({
  draggable: true,
  onDragStart: (e: DragEvent) => {
    e.dataTransfer.setData('text/x-subject', id);
    document.body.classList.add('dragging-subject');
  },
  onDragEnd: () => document.body.classList.remove('dragging-subject'),
});
