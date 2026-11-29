/* Library tab of built-in particle subjects (nebula, shapes, logo combo). */
import { Icon, I } from '../controls/icons.tsx';
import { ELEMENTS } from '../../model/project.ts';
import { useAssign } from './useAssign.ts';

const describeElement = (key: string) =>
  key === 'nebula'
    ? 'Free-floating dust'
    : key === 'combo'
      ? 'Logo with the Chicago photo inside'
      : 'Particles form the shape';

export function ElementsTab() {
  const assign = useAssign();
  return (
    <div className="list">
      {Object.entries(ELEMENTS).map(([key, label]) => (
        <div
          key={key}
          className="li"
          draggable
          onDragStart={e => e.dataTransfer.setData('text/x-subject', key)}
          onClick={() => assign(key)}
          title="Click: put on screen in the selected clip · or drag onto a clip"
        >
          <div className="sw">
            <Icon d={key === 'nebula' ? I.sparkle : I.shape} size={14} />
          </div>
          <div>
            <div className="nm">{label}</div>
            <div className="ds">{describeElement(key)}</div>
          </div>
        </div>
      ))}
    </div>
  );
}
