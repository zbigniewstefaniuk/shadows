import { useStudio, playState } from '../../store.ts';
import { EMITTER_PRESET_LABELS, type EmitterPreset } from '../../model/emitter-presets.ts';
import { MenuButton } from '../controls/menu-button.tsx';

export function AddEmitter() {
  const addEmitter = useStudio(s => s.addEmitter);
  return (
    <MenuButton
      label="＋ Add emitter"
      items={(Object.entries(EMITTER_PRESET_LABELS) as [EmitterPreset, string][]).map(([preset, label]) => ({
        label,
        onClick: () => addEmitter(preset, playState().t),
      }))}
    />
  );
}
