/* Library tab of emitter presets; a click adds one at the playhead. */
import { useStudio, playState } from '../../store.ts';
import { Icon, I } from '../controls/icons.tsx';
import { EMITTER_PRESET_LABELS, type EmitterPreset } from '../../model/project.ts';

const EMITTER_DESCRIPTIONS: Record<EmitterPreset, string> = {
  sparks: 'Sparks fly out in one burst, on a hit',
  ring: 'A flat ring of light pushes outwards',
  embers: 'Glowing embers drift up and flicker',
  dust: 'A slow haze of dust hangs in the air',
  logo: 'Particles trace the Experts Only logo',
  shed: 'The image sheds particles as it plays',
  flyoff: 'Particles fly off the image when it moves fast',
};

export function EmittersTab() {
  const addEmitter = useStudio(s => s.addEmitter);
  return (
    <div className="list">
      <p className="help" style={{ padding: '4px 8px' }}>
        Click to add one at the playhead. Move or trim it on the timeline; fine-tune it in the Inspector.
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
