import { useState, type PointerEvent } from 'react';
import { Checkbox } from '@base-ui/react/checkbox';
import { useMedia } from '../../server/media.ts';
import { useStudio, useProject } from '../../store.ts';
import { Section } from '../controls/section.tsx';
import { Check } from '../controls/icons.tsx';
import { clipPlaces } from '../../model/camera.ts';
import { shownClips } from '../../model/layers.ts';
import { clamp } from '../../model/song.ts';
import type { Clip, ClipPlace, PictureTarget } from '../../model/types.ts';
import { TARGET_CAMERA } from '../../constants.ts';
import { NumRow } from './num-row.tsx';

const NEW_TARGET: PictureTarget = { x: 0, y: 0, zoom: 2, angle: 0 };
const PLACE_AXES = [
  { key: 'x', label: 'Place X' },
  { key: 'y', label: 'Place Y' },
  { key: 'z', label: 'Place Z' },
] as const;
const percent = (share: number) => `${(50 + 50 * share).toFixed(2)}%`;
const round = (value: number) => Math.round(value * 100) / 100;

export function CameraTargets({ clip }: { clip: Clip }) {
  const media = useMedia();
  const setClip = useStudio(s => s.setClip);
  const project = useProject(p => p);
  const layout = useProject(p => p.scene.targetLayout);
  const spacing = useProject(p => p.scene.targetSpacing);
  const [picked, setPicked] = useState(0);
  const targets = clip.targets ?? [];
  const selected = Math.min(picked, targets.length - 1);
  const target = targets[selected];
  const item = media.find(m => m.id === clip.subject);
  const clips = shownClips(project);
  const index = Math.max(
    0,
    clips.findIndex(c => c.sourceId === clip.id),
  );
  const camClips = clips.map(c => ({ ...c, t0: 0, t1: 0 }));
  const place = clip.place ?? clipPlaces(camClips, layout, spacing)[index];
  const tag = 'cam' + clip.id;
  const setTargets = (next: PictureTarget[]) => setClip(clip.id, { targets: next.length ? next : undefined }, tag);
  const patchTarget = (patch: Partial<PictureTarget>) =>
    setTargets(targets.map((each, order) => (order === selected ? { ...each, ...patch } : each)));
  const patchPlace = (patch: Partial<ClipPlace>) => setClip(clip.id, { place: { ...place, ...patch } }, tag);
  const pointOf = (event: PointerEvent<HTMLElement>, pad: HTMLElement) => {
    const box = pad.getBoundingClientRect();
    return {
      x: round(clamp(((event.clientX - box.left) / box.width) * 2 - 1, -1, 1)),
      y: round(clamp(1 - ((event.clientY - box.top) / box.height) * 2, -1, 1)),
    };
  };
  const dragTarget = (event: PointerEvent<HTMLElement>, order: number) => {
    const pad = event.currentTarget.parentElement;
    if (!pad) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    setPicked(order);
  };
  const moveTarget = (event: PointerEvent<HTMLElement>, order: number) => {
    const pad = event.currentTarget.parentElement;
    if (!pad || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const point = pointOf(event, pad);
    setTargets(targets.map((each, n) => (n === order ? { ...each, ...point } : each)));
  };
  const addAt = (event: PointerEvent<HTMLElement>) => {
    if (targets.length >= TARGET_CAMERA.maxTargetsPerClip) return;
    setTargets([...targets, { ...NEW_TARGET, ...pointOf(event, event.currentTarget) }]);
    setPicked(targets.length);
  };
  return (
    <Section title="Camera targets" right={<span className="cam-count">{targets.length || 'whole picture'}</span>}>
      <div className="cam-pad" onPointerDown={addAt} title="Click to add a target the camera flies to">
        {item?.type === 'photo' && <img src={'/' + item.src} alt="" draggable={false} />}
        {item?.type === 'video' && <video src={'/' + item.src + '#t=1'} muted preload="metadata" />}
        {targets.map((each, order) => (
          <button
            key={order}
            className={'cam-dot' + (order === selected ? ' on' : '')}
            style={{ left: percent(each.x), top: percent(-each.y) }}
            onPointerDown={event => dragTarget(event, order)}
            onPointerMove={event => moveTarget(event, order)}
          >
            {order + 1}
          </button>
        ))}
      </div>
      <p className="help">
        {targets.length
          ? 'The camera visits the targets in order, sharing the clip equally. Drag a dot to move it.'
          : 'The camera frames the whole picture. Click the picture to add target points it flies between.'}
      </p>
      {target && (
        <>
          <NumRow
            label={`Zoom ${selected + 1}`}
            unit="×"
            value={target.zoom}
            min={1}
            max={TARGET_CAMERA.maxZoom}
            step={0.05}
            onChange={zoom => patchTarget({ zoom })}
          />
          <NumRow
            label={`Angle ${selected + 1}`}
            unit="°"
            value={target.angle}
            min={-TARGET_CAMERA.maxAngleDegrees}
            max={TARGET_CAMERA.maxAngleDegrees}
            step={1}
            onChange={angle => patchTarget({ angle })}
            help="Looks at the target from the side, which shows the picture's depth."
          />
          <div className="btnrow">
            <button
              className="pill danger"
              onClick={() => setTargets(targets.filter((_, order) => order !== selected))}
            >
              Remove target {selected + 1}
            </button>
          </div>
        </>
      )}
      <div className="row" title="Off: the clip sits where the project's layout puts it (Physics, Camera targets).">
        <div className="lab static">Own place</div>
        <div className="ctl">
          <Checkbox.Root
            className="bcheck"
            checked={!!clip.place}
            onCheckedChange={checked => setClip(clip.id, { place: checked ? place : undefined }, tag)}
          >
            <Checkbox.Indicator className="bcheck-ind">
              <Check />
            </Checkbox.Indicator>
          </Checkbox.Root>
        </div>
        <span />
      </div>
      {clip.place && (
        <>
          {PLACE_AXES.map(axis => (
            <NumRow
              key={axis.key}
              label={axis.label}
              unit=""
              value={round(place[axis.key])}
              min={-TARGET_CAMERA.placeRange}
              max={TARGET_CAMERA.placeRange}
              step={0.1}
              onChange={value => patchPlace({ [axis.key]: value })}
            />
          ))}
          <NumRow
            label="Facing"
            unit="°"
            value={round(place.turn)}
            min={-180}
            max={180}
            step={1}
            onChange={turn => patchPlace({ turn })}
          />
        </>
      )}
    </Section>
  );
}
