import { CLIP_GAP_PX } from '../../../constants.ts';
import { CAMP, LOOKS, TRANS } from '../../../model/project.ts';
import type { Clip, MediaItem } from '../../../model/types.ts';
import { seek } from '../../../runtime.ts';
import { studio, useStudio } from '../../../store.ts';
import { useSubjectView } from '../../use-subject-view.ts';
import { atBar, barsWide } from '../layout.ts';
import { useTimeline } from '../timeline-context.ts';
import { barsShown } from './clip-size.ts';
import { clipMenu, clipStartTime } from './clip-menu.ts';
import { useClipsLane } from './clips-lane-context.ts';
import { useLaneGesture, type LaneGesture } from './lane-gesture.ts';
import { ClipTransition } from './clip-transition.tsx';
import { useClipDrag } from './use-clip-drag.ts';

type ClipRole = 'resting' | 'lifted' | 'drop-on';

function roleOf(gesture: LaneGesture, id: string): ClipRole {
  if (gesture.kind === 'lifting' && gesture.id === id) return 'lifted';
  if (gesture.kind === 'lifting' && gesture.drop?.kind === 'swap' && gesture.drop.id === id) return 'drop-on';
  if (gesture.kind === 'dropping' && gesture.drop.kind === 'replace' && gesture.drop.id === id) return 'drop-on';
  return 'resting';
}
const liftedBy = (gesture: LaneGesture, id: string) =>
  gesture.kind === 'lifting' && gesture.id === id ? gesture.dx : 0;

export function ClipBlock({ clip }: { clip: Clip }) {
  const { openMenu } = useTimeline();
  const { barAt, cutBarAt } = useClipsLane();
  const { kind, label, item, problem } = useSubjectView(clip.subject);
  const selected = useStudio(s => s.selection.kind === 'clip' && s.selection.id === clip.id);
  const tool = useStudio(s => s.view.tool);
  const startDrag = useClipDrag(clip);
  const role = useLaneGesture(gesture => roleOf(gesture, clip.id));
  const dx = useLaneGesture(gesture => liftedBy(gesture, clip.id));
  const camera = CAMP[clip.camera]?.label ?? clip.camera;
  const look = LOOKS[clip.look]?.label ?? clip.look;
  return (
    <div
      className={`clip ${kind} ${role}${selected ? ' on' : ''}`}
      style={{
        left: atBar(clip.start),
        width: `max(2px, ${barsWide(barsShown(clip))} - ${CLIP_GAP_PX}px)`,
        transform: role === 'lifted' ? `translateX(${dx}px)` : undefined,
      }}
      title={problem ? `${label} · ${problem}` : `${label} · ${TRANS[clip.trans.kind]} in · ${camera} · ${look}`}
      onPointerDown={e => {
        if (e.button !== 0) return;
        if (tool === 'cut' || e.altKey) {
          studio().splitAt(cutBarAt(e));
          return;
        }
        studio().select('clip', clip.id);
        studio().setView({ inspector: 'selection' });
        startDrag(e);
      }}
      onDoubleClick={() => {
        if (tool === 'select') seek(clipStartTime(clip));
      }}
      onContextMenu={e => {
        e.preventDefault();
        studio().select('clip', clip.id);
        openMenu(e.clientX, e.clientY, clipMenu(clip, barAt(e)));
      }}
    >
      {item && kind !== 'unreadable' && <ClipPicture item={item} />}
      <ClipTransition clip={clip} />
      <div className="cl">{label}</div>
      <div className="cs">
        <span className="cbadge">{camera}</span>
        <span className="cbadge look">{look}</span>
      </div>
    </div>
  );
}

function ClipPicture({ item }: { item: MediaItem }) {
  return item.type === 'photo' ? (
    <div className="thumb strip" style={{ backgroundImage: `url(/${item.src})` }} />
  ) : (
    <video className="thumb vid" src={`/${item.src}#t=0.5`} muted preload="metadata" />
  );
}
