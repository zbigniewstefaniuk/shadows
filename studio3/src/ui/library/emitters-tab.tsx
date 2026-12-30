import { useStudio, playState } from '../../store.ts';
import { Icon, icons } from '../controls/icons.tsx';
import { EMITTER_PRESET_LABELS, type EmitterPreset } from '../../model/emitter-presets.ts';

const EMITTER_DESCRIPTIONS: Record<EmitterPreset, string> = {
  sparks: 'Sparks fly out in one burst, on a hit',
  beat: 'A small burst of sparks on every beat',
  fireworks: 'Rockets climb and burst into stars',
  ring: 'A flat ring of light pushes outwards',
  confetti: 'Paper shoots up, turns and falls',
  comets: 'Bright heads cross the frame and leave a tail',
  ribbons: 'Long ribbons of light wander in the air',
  vortex: 'Particles spiral into the centre',
  embers: 'Glowing embers drift up and flicker',
  dust: 'A slow haze of dust hangs in the air',
  snow: 'Snow falls slowly, near and far',
  smoke: 'Thick smoke rolls up from below',
  glitter: 'The picture sparkles with small stars',
  trace: 'Particles trace a text, a logo or a picture you choose',
  shed: 'The image sheds particles as it plays',
  crumble: 'The person’s outline crumbles into gold and teal strands',
  whirl: 'Ribbons of particles circle the person, in front and behind',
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
            <Icon d={icons.sparkle} size={14} />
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
