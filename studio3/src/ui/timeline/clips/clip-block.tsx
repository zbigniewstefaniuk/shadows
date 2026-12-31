import type { PointerEvent, ReactNode } from 'react';
import { CLIP_GAP_PX } from '../../../constants.ts';
import { CAMP, LOOKS, TRANS } from '../../../model/project.ts';
import { raySceneLabel, showsOnlyScene } from '../../../model/ray-scene.ts';
import type { Clip, MediaItem } from '../../../model/types.ts';
import { useScenePictures } from '../../../ray-scene-frames.ts';
import { worldOf } from '../../../ray-tracer/film/worlds.ts';
import { seek } from '../../../runtime.ts';
import { useMedia } from '../../../server/media.ts';
import { studio, useStudio } from '../../../store.ts';
import type { MenuEntry } from '../../controls/context-menu.tsx';
import { useSoundsOf } from '../../use-clip-sound.ts';
import { useSubjectView } from '../../use-subject-view.ts';
import { atBar, barsWide } from '../layout.ts';
import { useTimeline } from '../timeline-context.ts';
import { barsShown } from './clip-size.ts';
import { clipStartTime } from './clip-menu.ts';
import { useClipsLane } from './clips-lane-context.ts';
import { useLaneGesture, type LaneGesture } from './lane-gesture.ts';
import { ClipTransition } from './clip-transition.tsx';
import { SoundGrip } from './sound-grip.tsx';

type ClipRole = 'resting' | 'lifted' | 'leaving' | 'drop-on';

function roleOf(gesture: LaneGesture, id: string): ClipRole {
  if (gesture.kind === 'lifting' && gesture.id === id) return 'lifted';
  if (gesture.kind === 'landing' && gesture.id === id) return 'leaving';
  if (gesture.kind === 'lifting' && gesture.drop?.kind === 'swap' && gesture.drop.id === id) return 'drop-on';
  if (gesture.kind === 'dropping' && gesture.drop.kind === 'replace' && gesture.drop.id === id) return 'drop-on';
  return 'resting';
}
const liftedBy = (gesture: LaneGesture, id: string) =>
  gesture.kind === 'lifting' && gesture.id === id ? gesture.dx : 0;

interface ClipBlockProps {
  clip: Clip;
  startDrag: (event: PointerEvent<HTMLElement>) => void;
  menuAt: (bar: number) => MenuEntry[];
  children?: ReactNode;
}

export function ClipBlock({ clip, startDrag, menuAt, children }: ClipBlockProps) {
  const { openMenu } = useTimeline();
  const { barAt, cutBarAt } = useClipsLane();
  const { kind, label: subjectLabel, item, problem } = useSubjectView(clip.subject);
  const media = useMedia();
  const scenePicture = useScenePictures(pictures => pictures[clip.id]);
  const selected = useStudio(s => s.selection.kind === 'clip' && s.selection.id === clip.id);
  const tool = useStudio(s => s.view.tool);
  const hasSound = useSoundsOf([clip]).size > 0;
  const role = useLaneGesture(gesture => roleOf(gesture, clip.id));
  const dx = useLaneGesture(gesture => liftedBy(gesture, clip.id));
  const camera = CAMP[clip.camera]?.label ?? clip.camera;
  const look = LOOKS[clip.look]?.label ?? clip.look;
  const { rayScene } = clip;
  const label = rayScene && showsOnlyScene(clip) ? raySceneLabel(rayScene, media) : subjectLabel;
  return (
    <div
      className={`clip ${kind} ${role}${selected ? ' on' : ''}${hasSound ? ' has-sound' : ''}`}
      style={{
        left: atBar(clip.start),
        width: `max(2px, ${barsWide(barsShown(clip))} - ${CLIP_GAP_PX}px)`,
        transform: role === 'lifted' ? `translateX(${dx}px)` : undefined,
      }}
      title={problem ? `${label} · ${problem}` : `${label} · ${TRANS[clip.trans.kind]} in · ${camera} · ${look}`}
      onPointerDown={e => {
        if (e.button !== 0) return;
        if (tool === 'cut' || e.altKey) {
          studio().splitAt(cutBarAt(e), clip.id);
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
        openMenu(e.clientX, e.clientY, menuAt(barAt(e)));
      }}
    >
      {rayScene && scenePicture && <div className="thumb scene" style={{ backgroundImage: `url(${scenePicture})` }} />}
      {item && kind !== 'unreadable' && <ClipPicture item={item} />}
      <ClipTransition clip={clip} />
      <div className="cl">{label}</div>
      <div className="cs">
        <span className="cbadge">{camera}</span>
        <span className="cbadge look">{look}</span>
        {rayScene && <span className="cbadge">{worldOf(rayScene.world).label}</span>}
      </div>
      {hasSound && <SoundGrip clip={clip} />}
      {children}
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
