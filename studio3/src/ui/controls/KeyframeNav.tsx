/* A param row's keyframe buttons: jump to the previous key, add/remove a key at the playhead, jump to the next key. */
import { useStudio } from '../../store.ts';
import { barT } from '../../model/song.ts';
import { seek } from '../../runtime.ts';
import type { Key } from '../../model/types.ts';

export function KeyframeNav({
  path,
  keys,
  bar,
  now,
}: {
  path: string;
  /** the row's keyframes, or null while it isn't animated */
  keys: Key[] | null;
  /** the playhead, in bars */
  bar: number;
  /** the playhead in seconds, read when a button is clicked */
  now: () => number;
}) {
  const toggleKey = useStudio(s => s.toggleKey),
    clearKeys = useStudio(s => s.clearKeys),
    setFocus = useStudio(s => s.setFocusParam);
  const animated = !!keys,
    onKey = !!keys && keys.some(k => Math.abs(k.t - bar) < 1e-3);
  const prevKey = keys ? [...keys].reverse().find(k => k.t < bar - 1e-3) : undefined,
    nextKey = keys ? keys.find(k => k.t > bar + 1e-3) : undefined;
  return (
    <div className="kfnav">
      <button
        className="kn"
        disabled={!prevKey}
        title="Previous keyframe"
        onClick={() => {
          if (prevKey) {
            seek(barT(prevKey.t));
            setFocus(path);
          }
        }}
      >
        <svg viewBox="0 0 8 10">
          <path d="M7 1L2 5l5 4z" />
        </svg>
      </button>
      <button
        className={'kf' + (animated ? ' anim' : '') + (onKey ? ' on' : '')}
        title={
          animated
            ? (onKey ? 'Remove this keyframe' : 'Add a keyframe here') + ' · Alt-click: remove all keyframes'
            : 'Animate: add a keyframe at the playhead'
        }
        onClick={e => {
          if (e.altKey && animated) clearKeys(path, now());
          else toggleKey(path, now());
          setFocus(path);
        }}
      >
        <svg viewBox="0 0 12 12">
          <path className="d" d="M6 1l5 5-5 5-5-5z" />
        </svg>
      </button>
      <button
        className="kn"
        disabled={!nextKey}
        title="Next keyframe"
        onClick={() => {
          if (nextKey) {
            seek(barT(nextKey.t));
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
