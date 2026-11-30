import { useStudio, useProject } from '../../store.ts';
import { Section } from '../controls/Section.tsx';
import { Popup } from '../controls/Popup.tsx';
import type { FallOffColorMode } from '../../model/types.ts';
import { ColorStopsEditor, CurveEditor, curveShapeName } from './LifeCurves.tsx';

const COLOR_MODE_LABELS: Record<FallOffColorMode, string> = {
  picture: 'Keep the picture’s colour',
  pictureToStops: 'Picture → over life',
  stops: 'Over life',
};

export function FallOffLife() {
  const fallOff = useProject(p => p.fallOff);
  const setFallOff = useStudio(s => s.setFallOff);
  return (
    <Section
      title="Fall-off particles · over life"
      right={<span className="sh-sum">{`size ${curveShapeName(fallOff.sizeCurve).toLowerCase()}`}</span>}
    >
      <p className="help fall-help">
        How particles that tear off the image change while they fly, from the moment they let go (birth) to the end of
        their Life.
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
        <ColorStopsEditor
          stops={fallOff.colorStops}
          firstFromPicture={fallOff.colorMode === 'pictureToStops'}
          onChange={colorStops => setFallOff({ colorStops }, 'fallColor')}
        />
      )}
    </Section>
  );
}
