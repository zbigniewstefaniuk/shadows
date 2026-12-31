import { Checkbox } from '@base-ui/react/checkbox';
import { ACCENT_TRANS, transPicker } from '../../model/project.ts';
import { BEAT } from '../../model/song.ts';
import type { Clip } from '../../model/types.ts';
import { useProject, useStudio } from '../../store.ts';
import { Check } from '../controls/icons.tsx';
import { Popup } from '../controls/popup.tsx';
import { Section } from '../controls/section.tsx';
import { NumRow } from './num-row.tsx';

export function TransitionSection({ clip }: { clip: Clip }) {
  const setClip = useStudio(s => s.setClip);
  const setTransKind = useStudio(s => s.setTransKind);
  const sceneDebris = useProject(p => p.scene.debris);
  const { id, trans } = clip;
  return (
    <Section title="Transition in" remember="clip-transition">
      <div className="row">
        <div className="lab static">Type</div>
        <div className="ctl">
          <Popup value={trans.kind} options={transPicker(trans.kind)} onChange={v => setTransKind(id, v)} />
        </div>
        <span />
      </div>
      {ACCENT_TRANS.has(trans.kind) && (
        <div className="row">
          <div className="lab static">Red accent</div>
          <div className="ctl">
            <Checkbox.Root
              className="bcheck"
              checked={trans.accent}
              onCheckedChange={checked => setClip(id, { trans: { accent: checked } })}
            >
              <Checkbox.Indicator className="bcheck-ind">
                <Check />
              </Checkbox.Indicator>
            </Checkbox.Root>
          </div>
          <span />
        </div>
      )}
      <NumRow
        label="Length"
        unit="beats"
        value={trans.beats}
        min={0.25}
        max={32}
        step={0.25}
        onChange={v => setClip(id, { trans: { beats: v } }, 'tl' + id)}
      />
      <NumRow
        label="Lead-in"
        unit="beats"
        value={trans.lead}
        min={0}
        max={8}
        step={0.25}
        onChange={v => setClip(id, { trans: { lead: v } }, 'tlead' + id)}
        help="Anticipation before the cut (the supernova implodes before the downbeat)."
      />
      <NumRow
        label="Debris"
        unit="%"
        value={trans.debris ?? sceneDebris}
        min={0}
        max={100}
        step={1}
        onChange={v => setClip(id, { trans: { debris: v } }, 'tdeb' + id)}
        help="Share of particles that fly; the rest morph quietly. Default comes from Whole project."
      />
      <p className="help">
        The transition starts {trans.lead} beats before the cut and lasts {trans.beats} beats (
        {(trans.beats * BEAT).toFixed(2)} s).
      </p>
    </Section>
  );
}
