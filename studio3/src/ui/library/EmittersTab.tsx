/* Library tab of emitter presets; a click adds one at the playhead. */
import { useStudio, playState } from '../../store.ts';
import { Icon, I } from '../controls/icons.tsx';
import { EMITTER_PRESET_LABELS, type EmitterPreset } from '../../model/project.ts';

const EMITTER_DESCRIPTIONS: Record<EmitterPreset, string> = {
  sparks: 'Explode · radial sparks on a hit',
  ring: 'Explode · flat shockwave',
  embers: 'Continuous · rising, flickering',
  dust: 'Continuous · slow volumetric haze',
  logo: 'Continuous · traces the Experts Only outline',
  shed: 'Continuous · peels particles off the current image',
  flyoff: 'Speed trigger · the image throws particles along its motion above 70 mph',
};

export function EmittersTab() {
  const addEmitter = useStudio(s => s.addEmitter);
  return (
    <div className="list">
      <p className="help" style={{ padding: '4px 8px' }}>
        Particle layers in the style of Trapcode Particular. Added at the playhead; adjust them in the Inspector and
        move them on the timeline.
      </p>
      {(Object.entries(EMITTER_PRESET_LABELS) as [EmitterPreset, string][]).map(([preset, label]) => (
        <div key={preset} className="li" onClick={() => addEmitter(preset, playState().t)}>
          <div className="sw">
            <Icon d={I.sparkle} size={14} />
          </div>
          <div>
            <div className="nm">{label}</div>
            <div className="ds">{EMITTER_DESCRIPTIONS[preset]}</div>
          </div>
        </div>
      ))}
    </div>
  );
}
