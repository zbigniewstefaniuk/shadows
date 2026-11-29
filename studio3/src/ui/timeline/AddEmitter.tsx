/* "＋ Add emitter": a menu of emitter presets, added at the playhead */
import { useStudio, playState } from '../../store.ts';
import { EMITTER_PRESET_LABELS, type EmitterPreset } from '../../model/project.ts';
import { MenuButton } from '../controls/MenuButton.tsx';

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
