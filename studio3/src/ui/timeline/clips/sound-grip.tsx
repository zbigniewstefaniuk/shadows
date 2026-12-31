import type { PointerEvent } from 'react';
import { slidVideo } from '../../../model/clip-video.ts';
import { laneOf } from '../../../model/layers.ts';
import { BAR } from '../../../model/song.ts';
import type { Clip } from '../../../model/types.ts';
import { mediaNow } from '../../../server/media.ts';
import { currentProject, studio } from '../../../store.ts';
import { signedMs } from '../../controls/number-format.ts';
import { captureDrag } from '../pointer.ts';
import { useTimeline } from '../timeline-context.ts';

export function SoundGrip({ clip }: { clip: Clip }) {
  const { axisRef } = useTimeline();
  const startSlide = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || event.altKey || studio().view.tool === 'cut') return;
    const { pxPerBar } = axisRef.current;
    const lane = laneOf(currentProject(), clip.id);
    const index = lane.findIndex(({ id }) => id === clip.id);
    studio().select('clip', clip.id);
    captureDrag(
      event,
      (dx, ev) => {
        const shift = (dx / pxPerBar) * BAR;
        studio().setClip(clip.id, slidVideo(mediaNow(), lane, index, shift), `slide-${clip.id}`);
        studio().setDrag({
          x: ev.clientX,
          y: ev.clientY,
          title: 'Slide the video under its clip',
          text: `${signedMs(shift)} in the song`,
        });
      },
      () => studio().setDrag(null),
    );
  };
  return (
    <div
      className="sound-grip"
      title="The video’s own sound (amber) above the song (blue) · drag sideways to slide the video until they line up"
      onPointerDown={startSlide}
    />
  );
}
