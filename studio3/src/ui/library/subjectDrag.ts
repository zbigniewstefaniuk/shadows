import type { DragEvent } from 'react';

export const subjectDrag = (id: string) => ({
  draggable: true,
  onDragStart: (e: DragEvent) => {
    e.dataTransfer.setData('text/x-subject', id);
    document.body.classList.add('dragging-subject');
  },
  onDragEnd: () => document.body.classList.remove('dragging-subject'),
});
