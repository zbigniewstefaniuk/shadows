import { OWN_SETTINGS_SECTION, SAME_BAR } from '../../constants.ts';
import type { Span } from '../../model/arrange.ts';
import { canBeOwn, canFollowProject } from '../../model/own-settings.ts';
import { scopeOf, type ParamScope } from '../../model/param-path.ts';
import { tBar } from '../../model/song.ts';
import type { ParamValue } from '../../model/types.ts';
import { currentProject, playState, studio } from '../../store.ts';
import type { MenuEntry } from './context-menu.tsx';

interface RowMenuTarget {
  readonly path: string;
  readonly clipId: string;
  readonly span?: Span;
  readonly standard: ParamValue;
}

export function showOwnSettings() {
  const { view, setView } = studio();
  setView({ inspector: 'selection', sectionsOpen: { ...view.sectionsOpen, [OWN_SETTINGS_SECTION]: true } });
  requestAnimationFrame(() =>
    document.getElementById(OWN_SETTINGS_SECTION)?.scrollIntoView({ block: 'start', behavior: 'smooth' }),
  );
}

const OWNERS: Record<ParamScope['kind'], string> = { project: 'the clip', clip: 'the clip', emitter: 'the emitter' };

function keyEntries({ path, span }: RowMenuTarget): MenuEntry[] {
  const keys = currentProject().anim[path] ?? [];
  const { t } = playState();
  const here = keys.some(key => Math.abs(key.t - tBar(t)) < SAME_BAR);
  return [
    {
      label: here ? 'Remove the keyframe at the playhead' : 'Add a keyframe at the playhead',
      onClick: () => studio().toggleKey(path, t),
    },
    ...(span
      ? [
          {
            label: `Add keyframes at both ends of ${OWNERS[scopeOf(path).kind]}`,
            onClick: () => studio().animateAcross(path, span),
          },
        ]
      : []),
    ...(keys.length
      ? [{ label: `Remove all ${keys.length} keyframes`, danger: true, onClick: () => studio().clearKeys(path, t) }]
      : []),
  ];
}

function makeOwn(clipId: string, key: string) {
  studio().select('clip', clipId);
  studio().setOnlyHere(clipId, key);
  showOwnSettings();
}

function scopeEntries({ path, clipId }: RowMenuTarget): MenuEntry[] {
  const { kind, key } = scopeOf(path);
  if (kind === 'project' && canBeOwn(key))
    return [{ label: 'Change it only in this clip', onClick: () => makeOwn(clipId, key) }];
  if (kind === 'clip' && canFollowProject(key))
    return [{ label: 'Follow the whole project again', onClick: () => studio().followProject(path) }];
  return [];
}

export const rowMenu = (target: RowMenuTarget): MenuEntry[] => [
  ...keyEntries(target),
  '-',
  ...scopeEntries(target),
  {
    label: 'Back to its default',
    onClick: () => studio().setParam(target.path, target.standard, playState().t),
  },
];
