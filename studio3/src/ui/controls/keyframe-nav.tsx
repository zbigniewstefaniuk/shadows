import { useShallow } from 'zustand/react/shallow';
import { SAME_BAR } from '../../constants.ts';
import { currentProject, usePlay, useStudio } from '../../store.ts';
import { barInScope, keySecond } from '../../store/key-time.ts';
import { tBar } from '../../model/song.ts';
import { seek } from '../../runtime.ts';
import type { Key } from '../../model/types.ts';

interface Surroundings {
  previous?: Key;
  here?: Key;
  next?: Key;
}

const surroundings = (keys: Key[], bar: number): Surroundings => ({
  previous: keys.findLast(key => key.t < bar - SAME_BAR),
  here: keys.find(key => Math.abs(key.t - bar) < SAME_BAR),
  next: keys.find(key => key.t > bar + SAME_BAR),
});
const NOT_ANIMATED: Surroundings = {};

const DIAMOND_LOOKS = {
  none: { className: 'kf', title: 'Animate: add a keyframe at the playhead' },
  elsewhere: { className: 'kf anim', title: 'Add a keyframe here · Alt-click: remove all keyframes' },
  here: { className: 'kf anim on', title: 'Remove this keyframe · Alt-click: remove all keyframes' },
};

interface KeyDiamondProps {
  path: string;
  state: keyof typeof DIAMOND_LOOKS;
  now: () => number;
}

export function KeyDiamond({ path, state, now }: KeyDiamondProps) {
  const toggleKey = useStudio(s => s.toggleKey);
  const clearKeys = useStudio(s => s.clearKeys);
  const setFocus = useStudio(s => s.setFocusParam);
  return (
    <button
      {...DIAMOND_LOOKS[state]}
      onClick={e => {
        if (e.altKey && state !== 'none') clearKeys(path, now());
        else toggleKey(path, now());
        setFocus(path);
      }}
    >
      <svg viewBox="0 0 12 12">
        <path className="d" d="M6 1l5 5-5 5-5-5z" />
      </svg>
    </button>
  );
}

interface KeyframeNavProps {
  path: string;
  keys: Key[] | null;
  now: () => number;
}

export function KeyframeNav({ path, keys, now }: KeyframeNavProps) {
  const setFocus = useStudio(s => s.setFocusParam);
  const { previous, here, next } = usePlay(
    useShallow(({ t }) => (keys ? surroundings(keys, barInScope(currentProject(), path, tBar(t))) : NOT_ANIMATED)),
  );
  return (
    <div className="kfnav">
      <button
        className="kn"
        disabled={!previous}
        title="Previous keyframe"
        onClick={() => {
          if (previous) {
            seek(keySecond(currentProject(), path, previous.t));
            setFocus(path);
          }
        }}
      >
        <svg viewBox="0 0 8 10">
          <path d="M7 1L2 5l5 4z" />
        </svg>
      </button>
      <KeyDiamond path={path} state={here ? 'here' : keys ? 'elsewhere' : 'none'} now={now} />
      <button
        className="kn"
        disabled={!next}
        title="Next keyframe"
        onClick={() => {
          if (next) {
            seek(keySecond(currentProject(), path, next.t));
            setFocus(path);
          }
        }}
      >
        <svg viewBox="0 0 8 10">
          <path d="M1 1l5 4-5 4z" />
        </svg>
      </button>
    </div>
  );
}
