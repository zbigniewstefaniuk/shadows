import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { MediaItem } from '../../model/types.ts';
import { stillOf } from '../../server/media.ts';
import type { ClientPoint } from '../timeline/layout.ts';

export function CarriedPicture({ item }: { item: MediaItem }) {
  const [pointer, setPointer] = useState<ClientPoint | null>(null);
  useEffect(() => {
    const follow = ({ clientX, clientY }: DragEvent) => setPointer({ clientX, clientY });
    window.addEventListener('dragover', follow);
    return () => window.removeEventListener('dragover', follow);
  }, []);
  return (
    pointer &&
    createPortal(
      <div className="carried" style={{ left: pointer.clientX, top: pointer.clientY }}>
        <img src={stillOf(item)} alt="" />
        <span>{item.label}</span>
      </div>,
      document.body,
    )
  );
}
