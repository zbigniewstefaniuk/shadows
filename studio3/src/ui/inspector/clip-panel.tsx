import { useMedia } from '../../server/media.ts';
import { useProject, useStudio } from '../../store.ts';
import { Section } from '../controls/section.tsx';
import { Popup } from '../controls/popup.tsx';
import { CAMP, LOOKS } from '../../model/project.ts';
import { fmtBar, barT } from '../../model/song.ts';
import { setPlaying, seek } from '../../runtime.ts';
import { MotionSection } from './motion-section.tsx';
import { SubjectPicker } from './subject-picker.tsx';
import { useCurrentClip } from './use-current-clip.ts';
import { useHasParticles } from './use-has-particles.ts';
import { VideoTrimSection } from './video-trim.tsx';
import { CameraTargets } from './camera-targets.tsx';
import { ClipSoundSection } from './clip-sound-section.tsx';
import { OwnSettingsSection } from './own-settings-section.tsx';
import { PictureSection } from './picture-section.tsx';
import { RaySceneSection } from './ray-scene-section.tsx';
import { TransitionSection } from './transition-section.tsx';

export function ClipPanel() {
  const clip = useCurrentClip();
  const media = useMedia();
  const setClip = useStudio(s => s.setClip);
  const deleteClip = useStudio(s => s.deleteClip);
  const flying = useProject(p => p.scene.camMode === 'targets');
  const hasParticles = useHasParticles(clip);
  const { id } = clip;
  const length = clip.end - clip.start;
  const video = media.find(m => m.id === clip.subject && m.type === 'video');
  return (
    <>
      <PictureSection clip={clip} />
      {video && <ClipSoundSection clip={clip} item={video} />}
      {video && <VideoTrimSection key={`trim ${id}`} clip={clip} item={video} />}
      <RaySceneSection clip={clip} />
      <Section
        title="Clip"
        remember="clip"
        right={
          <span style={{ color: 'var(--t3)', fontWeight: 400 }}>
            {fmtBar(clip.start)} → {fmtBar(clip.end)} · {length.toFixed(2)} bars
          </span>
        }
      >
        {clip.rayScene && (
          <SubjectPicker
            key={id}
            label="On screen"
            subject={clip.subject}
            mediaLabel="Photo or video"
            onChange={subject => setClip(id, { subject })}
          />
        )}
        {!flying && hasParticles && (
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
        {!hasParticles && (
          <p className="help">Camera and Motion move particles. There are none here, so both are hidden.</p>
        )}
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
      <TransitionSection clip={clip} />
      {hasParticles && <MotionSection clip={clip} />}
      <OwnSettingsSection clip={clip} />
    </>
  );
}
