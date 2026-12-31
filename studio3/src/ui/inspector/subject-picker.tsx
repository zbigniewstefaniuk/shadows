import { NEBULA_SUBJECT } from '../../constants.ts';
import { elementOf } from '../../model/elements.ts';
import { useMedia } from '../../server/media.ts';
import { studio } from '../../store.ts';
import { Popup } from '../controls/popup.tsx';
import { ElementFields, particleOptions } from './element-fields.tsx';
import { LargePictureButton } from './picture-button.tsx';

const FROM_LIBRARY = 'library';

interface SubjectPickerProps {
  label: string;
  subject: string;
  mediaLabel: string;
  onChange: (subject: string) => void;
}

export function SubjectPicker({ label, subject, mediaLabel, onChange }: SubjectPickerProps) {
  const media = useMedia();
  const element = elementOf(subject);
  const isPicture = !element && subject !== NEBULA_SUBJECT;
  const pick = (next: string) => {
    if (next === FROM_LIBRARY) studio().setView({ picking: 'subject' });
    else onChange(next);
  };
  return (
    <>
      <div className="row">
        <div className="lab static">{label}</div>
        <div className="ctl">
          <Popup
            value={isPicture ? FROM_LIBRARY : subject}
            options={{ [FROM_LIBRARY]: mediaLabel, ...particleOptions(subject, media) }}
            onChange={pick}
          />
        </div>
        <span />
      </div>
      {isPicture && <LargePictureButton place="subject" mediaId={subject} />}
      {element && <ElementFields element={element} onChange={onChange} />}
    </>
  );
}
