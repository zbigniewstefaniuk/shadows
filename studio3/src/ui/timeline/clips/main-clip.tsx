import type { Clip } from '../../../model/types.ts';
import { ClipBlock } from './clip-block.tsx';
import { mainClipMenu } from './clip-menu.ts';
import { useClipDrag } from './use-clip-drag.ts';

export function MainClip({ clip }: { clip: Clip }) {
  const startDrag = useClipDrag(clip);
  return <ClipBlock clip={clip} startDrag={startDrag} menuAt={bar => mainClipMenu(clip, bar)} />;
}
