/* Physics tab row for the wind direction: a compass dial plus a degree field. */
import { useStudio, useProject } from '../../store.ts';
import { NumField } from '../controls/NumField.tsx';
import { Compass } from '../controls/Compass.tsx';
import type { Project } from '../../model/types.ts';

function describeDirection(degrees: number, mode: Project['scene']['windMode']) {
  if (mode === 'vortex') return 'vortex (direction unused)';
  if (degrees === 0) return 'toward camera';
  if (Math.abs(degrees) === 180) return 'away from camera';
  return degrees < 0 ? `${-degrees}° left` : `${degrees}° right`;
}

export function WindDirRow() {
  const degrees = useProject(p => p.scene.windDir),
    mode = useProject(p => p.scene.windMode),
    setParam = useStudio(s => s.setParam);
  return (
    <div className="row" title="Drag the dial; hold Shift to snap to 45°">
      <div className="lab static">Direction</div>
      <div className="ctl">
        <Compass value={degrees} onChange={d => setParam('windDir', d, 0, 'winddir')} />
        <div style={{ display: 'grid', gap: 4 }}>
          <NumField value={degrees} step={1} min={-180} max={180} onChange={d => setParam('windDir', d, 0)} />
          <span className="unit" style={{ width: 'auto' }}>
            {describeDirection(degrees, mode)}
          </span>
        </div>
      </div>
      <span />
    </div>
  );
}
