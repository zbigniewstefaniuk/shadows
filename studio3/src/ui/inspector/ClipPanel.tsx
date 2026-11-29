/* Selection tab for a clip: what's on screen, its transition in, and its motion keyframes. */
import { useStudio, useProject, type MotionPreset } from '../../store.ts';
import { Section } from '../controls/Section.tsx';
import { ParamRow } from '../controls/ParamRow.tsx';
import { Popup } from '../controls/Popup.tsx';
import { ELEMENTS, TRANS, CAMP, LOOKS, MOTION_PARAMS } from '../../model/project.ts';
import { fmtBar, barT, BEAT } from '../../model/song.ts';
import { setPlaying, seek } from '../../runtime.ts';
import type { MediaItem } from '../../model/types.ts';
import { NumRow } from './NumRow.tsx';
import { useCurrentClip } from './useCurrentClip.ts';

const MOTION_PRESETS: [MotionPreset, string][] = [
  ['spin-left', 'Spin left'],
  ['spin-right', 'Spin right'],
  ['whip', 'Whip'],
  ['swing', 'Swing'],
  ['tilt', 'Tilt'],
  ['push', 'Push'],
  ['reset', 'Clear'],
];

/** Popup options for one kind of library media: id → "id · label" */
const mediaOptions = (media: MediaItem[], type: MediaItem['type']) =>
  Object.fromEntries(media.filter(m => m.type === type).map(m => [m.id, `${m.id} · ${m.label}`]));

export function ClipPanel() {
  const clip = useCurrentClip(),
    media = useStudio(s => s.media),
    setClip = useStudio(s => s.setClip),
    setTransKind = useStudio(s => s.setTransKind),
    applyMotionPreset = useStudio(s => s.applyMotionPreset);
  const deleteClip = useStudio(s => s.deleteClip),
    sceneDebris = useProject(p => p.scene.debris);
  if (!clip) return <div className="empty">No clip.</div>;
  const { id, trans } = clip,
    length = clip.end - clip.start;
  return (
    <>
      <Section
        title="Clip"
        right={
          <span style={{ color: 'var(--t3)', fontWeight: 400 }}>
            {fmtBar(clip.start)} → {fmtBar(clip.end)} · {length.toFixed(2)} bars
          </span>
        }
      >
        <div className="row">
          <div className="lab static">On screen</div>
          <div className="ctl">
            <Popup
              value={clip.subject}
              groups={[
                ['Particles', ELEMENTS],
                ['Photos', mediaOptions(media, 'photo')],
                ['Videos', mediaOptions(media, 'video')],
              ]}
              onChange={v => setClip(id, { subject: v })}
            />
          </div>
          <span />
        </div>
        <div className="row">
          <div className="lab static">Camera</div>
          <div className="ctl">
            <Popup value={clip.camera} options={CAMP} onChange={v => setClip(id, { camera: v })} />
          </div>
          <span />
        </div>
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
      <Section title="Transition in">
        <div className="row">
          <div className="lab static">Type</div>
          <div className="ctl">
            <Popup value={trans.kind} options={TRANS} onChange={v => setTransKind(id, v)} />
          </div>
          <span />
        </div>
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
          help="Share of particles that fly; the rest morph quietly. Default comes from Physics."
        />
        <p className="help">
          The transition starts {trans.lead} beats before the cut and lasts {trans.beats} beats (
          {(trans.beats * BEAT).toFixed(2)} s).
        </p>
      </Section>
      <Section title="Motion (keyframes)">
        <p className="help">
          Moving the image is what makes particles fall off: spin it and the outer parts tear away and fly in the
          direction they were moving.
        </p>
        <div className="btnrow">
          {MOTION_PRESETS.map(([preset, label]) => (
            <button key={preset} className="pill" onClick={() => applyMotionPreset(id, preset)}>
              {label}
            </button>
          ))}
        </div>
        {MOTION_PARAMS.map(p => (
          <ParamRow key={p.key} path={p.key} />
        ))}
      </Section>
    </>
  );
}
