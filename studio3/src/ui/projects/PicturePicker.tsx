import { Toggle } from '@base-ui/react/toggle';
import { ToggleGroup } from '@base-ui/react/toggle-group';
import type { MediaItem } from '../../model/types.ts';
import { Thumb } from './Thumb.tsx';

export function PicturePicker({
  pictures,
  chosen,
  onChange,
}: {
  pictures: MediaItem[];
  chosen: string[];
  onChange: (chosen: string[]) => void;
}) {
  const everyId = pictures.map(item => item.id);
  const allChosen = chosen.length === pictures.length;
  return (
    <section>
      <div className="picker-bar">
        <span>
          {chosen.length} of {pictures.length} used in the project
        </span>
        <button type="button" className="tb" onClick={() => onChange(allChosen ? [] : everyId)}>
          {allChosen ? 'Clear' : 'Choose all'}
        </button>
      </div>
      <ToggleGroup multiple className="picker" value={chosen} onValueChange={next => onChange([...next])}>
        {pictures.map(item => (
          <Toggle key={item.id} value={item.id} className="picker-item" title={item.label} aria-label={item.label}>
            <Thumb item={item} />
          </Toggle>
        ))}
      </ToggleGroup>
    </section>
  );
}
