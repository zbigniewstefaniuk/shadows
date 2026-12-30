import { useStudio, useProject } from '../../store.ts';
import { Popup } from '../controls/popup.tsx';
import type { FallOffColorMode } from '../../model/types.ts';
import { ColorStopsEditor, CurveEditor } from './life-curves.tsx';
import { NumRow } from './num-row.tsx';

const COLOR_MODE_LABELS: Record<FallOffColorMode, string> = {
  picture: 'Keep the picture’s colour',
  pictureToStops: 'Picture → over life',
  stops: 'Over life',
};

export function FallOffLife() {
  const fallOff = useProject(p => p.fallOff);
  const setFallOff = useStudio(s => s.setFallOff);
  return (
    <>
      <p className="help fall-help">
        One look for every particle that leaves the picture: particles tearing off (Physics · falling off), motion spray
        on videos, and transition debris. Birth is when it lets go, death is the end of its flight.
      </p>
      <div className="fall-label">Size over life</div>
      <CurveEditor
        curve={fallOff.sizeCurve}
        axis="Size"
        onChange={sizeCurve => setFallOff({ sizeCurve }, 'fallSize')}
      />
      <div className="fall-label">Opacity over life</div>
      <CurveEditor
        curve={fallOff.opacityCurve}
        axis="Opacity"
        onChange={opacityCurve => setFallOff({ opacityCurve }, 'fallOpacity')}
      />
      <div className="fall-label fall-color">
        <span>Colour over life</span>
        <Popup
          value={fallOff.colorMode}
          options={COLOR_MODE_LABELS}
          onChange={colorMode => setFallOff({ colorMode })}
        />
      </div>
      {fallOff.colorMode !== 'picture' && (
        <>
          <NumRow
            label="Colour mix"
            unit="%"
            value={fallOff.colorShare}
            min={0}
            max={100}
            step={1}
            help="Share of the flying particles that take these colours; the rest keep the picture's own colour."
            onChange={colorShare => setFallOff({ colorShare }, 'fallColorShare')}
          />
          <ColorStopsEditor
            stops={fallOff.colorStops}
            firstFromPicture={fallOff.colorMode === 'pictureToStops'}
            onChange={colorStops => setFallOff({ colorStops }, 'fallColor')}
          />
        </>
      )}
    </>
  );
}
