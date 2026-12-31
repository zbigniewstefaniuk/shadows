import { Select } from '@base-ui/react/select';
import { type WorldId, WORLD_IDS, worldOf } from '../../ray-tracer/film/worlds.ts';
import { scenePictureOf } from './scene-pictures.ts';

const NO_SCENE = 'No 3D scene';

interface ScenePickerProps {
  world: WorldId | null;
  onPick: (world: WorldId | null) => void;
}

export function ScenePicker({ world, onPick }: ScenePickerProps) {
  return (
    <Select.Root value={world} onValueChange={onPick}>
      <Select.Trigger className="pop scene-trigger" aria-label="Scene">
        <SceneTile world={world} />
        <Select.Icon className="pop-icon">
          <svg viewBox="0 0 8 12">
            <path d="M1 4l3-3 3 3M1 8l3 3 3-3" />
          </svg>
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner className="bsel-pos" sideOffset={4} alignItemWithTrigger={false} align="end">
          <Select.Popup className="bsel-pop scene-pop">
            <Select.List className="scene-tiles">
              {[null, ...WORLD_IDS].map(option => (
                <Select.Item key={option} value={option} className="scene-tile">
                  <SceneTile world={option} />
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}

function SceneTile({ world }: { world: WorldId | null }) {
  const picture = world && scenePictureOf(world);
  return (
    <>
      <span className="scene-tile-picture">{picture && <img src={picture} alt="" />}</span>
      <span className="scene-tile-name">{world ? worldOf(world).label : NO_SCENE}</span>
    </>
  );
}
