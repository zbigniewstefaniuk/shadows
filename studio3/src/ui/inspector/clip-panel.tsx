import { Checkbox } from '@base-ui/react/checkbox';
import { useMedia } from '../../server/media.ts';
import { useStudio, useProject, type MotionPreset } from '../../store.ts';
import { Section } from '../controls/section.tsx';
import { ParamRow } from '../controls/param-row.tsx';
import { Popup } from '../controls/popup.tsx';
import { Check } from '../controls/icons.tsx';
import { motionPath } from '../../model/own-settings.ts';
import type { Clip } from '../../model/types.ts';
import { transPicker, ACCENT_TRANS, CAMP, LOOKS, MOTION_PARAMS } from '../../model/project.ts';
import { fmtBar, barT, BEAT } from '../../model/song.ts';
import { setPlaying, seek } from '../../runtime.ts';
import { NumRow } from './num-row.tsx';
import { SubjectPicker } from './subject-picker.tsx';
import { useCurrentClip } from './use-current-clip.ts';
import { VideoTrimSection } from './video-trim.tsx';
import { CameraTargets } from './camera-targets.tsx';
import { ClipSoundSection } from './clip-sound-section.tsx';
import { OwnSettingsSection } from './own-settings-section.tsx';

const MOTION_PRESETS: { preset: MotionPreset; label: string }[] = [
  { preset: 'spin-left', label: 'Spin left' },
  { preset: 'spin-right', label: 'Spin right' },
  { preset: 'whip', label: 'Whip' },
  { preset: 'swing', label: 'Swing' },
  { preset: 'tilt', label: 'Tilt' },
  { preset: 'push', label: 'Push' },
  { preset: 'reset', label: 'Clear' },
];

export function ClipPanel() {
  const clip = useCurrentClip();
  const media = useMedia();
  const setClip = useStudio(s => s.setClip);
  const setTransKind = useStudio(s => s.setTransKind);
  const applyMotionPreset = useStudio(s => s.applyMotionPreset);
  const deleteClip = useStudio(s => s.deleteClip);
  const sceneDebris = useProject(p => p.scene.debris);
  const flying = useProject(p => p.scene.camMode === 'targets');
  if (!clip) return <div className="empty">No clip.</div>;
  const { id, trans } = clip;
  const length = clip.end - clip.start;
  const video = media.find(m => m.id === clip.subject && m.type === 'video');
  return (
    <>
      <Section
        title="Clip"
        remember="clip"
        right={
          <span style={{ color: 'var(--t3)', fontWeight: 400 }}>
            {fmtBar(clip.start)} → {fmtBar(clip.end)} · {length.toFixed(2)} bars
          </span>
        }
      >
        <SubjectPicker
          key={id}
          label="On screen"
          subject={clip.subject}
          offers={['photo', 'video']}
          onChange={subject => setClip(id, { subject })}
        />
        {!flying && (
          <div className="row">
            <div className="lab static">Camera</div>
            <div className="ctl">
              <Popup value={clip.camera} options={CAMP} onChange={v => setClip(id, { camera: v })} />
            </div>
            <span />
          </div>
        )}
        <div className="row">
          <div className="lab static">Look</div>
          <div className="ctl">
            <Popup value={clip.look} options={LOOKS} onChange={v => setClip(id, { look: v })} />
          </div>
          <span />
        </div>
        <div className="btnrow">
          <button
            className="pill"
            onClick={() => {
              setPlaying(false);
              seek(barT(Math.max(clip.start, -0.2)) + 0.01);
            }}
          >
            Go to start
          </button>
          <button className="pill danger" onClick={() => deleteClip(id)}>
            Delete clip
          </button>
        </div>
      </Section>
      {flying && <CameraTargets key={id} clip={clip} />}
      {video && <ClipSoundSection clip={clip} item={video} />}
      {video && <VideoTrimSection key={id} clip={clip} item={video} />}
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
      <Section title="Motion (keyframes)" remember="clip-motion">
        <p className="help">
          Moving the image is what makes particles fall off: spin it and the outer parts tear away and fly in the
          direction they were moving.
        </p>
        <div className="btnrow">
          {MOTION_PRESETS.map(({ preset, label }) => (
            <button key={preset} className="pill" onClick={() => applyMotionPreset(id, preset)}>
              {label}
            </button>
          ))}
        </div>
        {MOTION_PARAMS.map(({ key }) => (
          <MotionRow key={key} clip={clip} setting={key} />
        ))}
      </Section>
      <OwnSettingsSection clip={clip} />
    </>
  );
}

function MotionRow({ clip, setting }: { clip: Clip; setting: string }) {
  const path = useProject(p => motionPath(p, clip, setting));
  return <ParamRow path={path} span={clip} />;
}
