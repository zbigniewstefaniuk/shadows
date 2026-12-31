import { motionPath } from '../../model/own-settings.ts';
import { MOTION_PARAMS } from '../../model/project.ts';
import type { Clip } from '../../model/types.ts';
import { type MotionPreset, useProject, useStudio } from '../../store.ts';
import { ParamRow } from '../controls/param-row.tsx';
import { Section } from '../controls/section.tsx';

const MOTION_PRESETS: { preset: MotionPreset; label: string }[] = [
  { preset: 'spin-left', label: 'Spin left' },
  { preset: 'spin-right', label: 'Spin right' },
  { preset: 'whip', label: 'Whip' },
  { preset: 'swing', label: 'Swing' },
  { preset: 'tilt', label: 'Tilt' },
  { preset: 'push', label: 'Push' },
  { preset: 'reset', label: 'Clear' },
];

export function MotionSection({ clip }: { clip: Clip }) {
  const applyMotionPreset = useStudio(s => s.applyMotionPreset);
  const { id } = clip;
  return (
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
  );
}

function MotionRow({ clip, setting }: { clip: Clip; setting: string }) {
  const path = useProject(p => motionPath(p, clip, setting));
  return <ParamRow path={path} span={clip} />;
}
