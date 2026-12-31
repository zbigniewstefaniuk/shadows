import { Icon, icons } from '../controls/icons.tsx';
import { useMedia } from '../../server/media.ts';
import { NEBULA_SUBJECT } from '../../constants.ts';
import { defaultElement, elementSubject, ELEMENT_KINDS, ELEMENTS } from '../../model/elements.ts';
import type { ElementKind } from '../../model/types.ts';
import { useAssign } from './use-assign.ts';
import { subjectDrag } from './subject-drag.ts';

const ELEMENT_DESCRIPTIONS: Record<ElementKind, string> = {
  text: 'Particles spell your words; pick them in the Inspector',
  logo: 'Particles trace an image from the library',
  logoPhoto: 'A logo with a photo showing through its black areas',
  empty: 'Only the 3D scene and the emitters show',
};

interface ElementItem {
  subject: string;
  label: string;
  description: string;
  icon: string;
}

export function ElementsTab() {
  const assign = useAssign();
  const media = useMedia();
  const items: ElementItem[] = [
    { subject: NEBULA_SUBJECT, label: 'Particle nebula', description: 'Free-floating dust', icon: icons.sparkle },
    ...ELEMENT_KINDS.map(kind => ({
      subject: elementSubject(defaultElement(kind, media)),
      label: ELEMENTS[kind],
      description: ELEMENT_DESCRIPTIONS[kind],
      icon: icons.shape,
    })),
  ];
  return (
    <div className="list">
      {items.map(item => (
        <div
          key={item.label}
          className="li"
          {...subjectDrag(item.subject)}
          onClick={() => assign(item.subject)}
          title="Click: put on screen in the selected clip · or drag onto a clip, or to its edge for a new clip"
        >
          <div className="sw">
            <Icon d={item.icon} size={14} />
          </div>
          <div>
            <div className="nm">{item.label}</div>
            <div className="ds">{item.description}</div>
          </div>
        </div>
      ))}
    </div>
  );
}
