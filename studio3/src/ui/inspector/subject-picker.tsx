import { useMedia } from '../../server/media.ts';
import { clipLabel, elementOf, missingMedia } from '../../model/elements.ts';
import type { MediaItem } from '../../model/types.ts';
import { Popup } from '../controls/popup.tsx';
import { ElementFields, particleOptions } from './element-fields.tsx';

type MediaType = MediaItem['type'];

const GROUP_LABELS: Record<MediaType, string> = { photo: 'Photos', video: 'Videos' };

const mediaOptions = (media: MediaItem[], type: MediaType) =>
  Object.fromEntries(media.filter(m => m.type === type).map(m => [m.id, `${m.id} · ${m.label}`]));

interface SubjectPickerProps {
  label: string;
  subject: string;
  offers: readonly MediaType[];
  onChange: (subject: string) => void;
}

export function SubjectPicker({ label, subject, offers, onChange }: SubjectPickerProps) {
  const media = useMedia();
  const element = elementOf(subject);
  const pictureGone = !element && missingMedia(subject, media) !== undefined;
  return (
    <>
      <div className="row">
        <div className="lab static">{label}</div>
        <div className="ctl">
          <Popup
            value={subject}
            groups={[
              ...(pictureGone ? [['Missing', { [subject]: clipLabel(subject, media) }] as const] : []),
              ['Particles', particleOptions(subject, media)],
              ...offers.map(type => [GROUP_LABELS[type], mediaOptions(media, type)] as const),
            ]}
            onChange={onChange}
          />
        </div>
        <span />
      </div>
      {element && <ElementFields element={element} onChange={onChange} />}
    </>
  );
}
