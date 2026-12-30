import { INSIDE_CLIP_S } from '../../../constants.ts';
import { BAR_START, barT, fmtBar, snapBar } from '../../../model/song.ts';
import type { Clip } from '../../../model/types.ts';
import { seek } from '../../../runtime.ts';
import { splitAtPlayhead } from '../../../app/shortcuts.ts';
import { currentProject, playState, studio } from '../../../store.ts';
import type { MenuEntry } from '../../controls/context-menu.tsx';

export const clipStartTime = (clip: Clip) => barT(Math.max(clip.start, BAR_START)) + INSIDE_CLIP_S;

export function clipMenu(clip: Clip, bar: number): MenuEntry[] {
  const store = studio();
  const onlyClip = currentProject().clips.length < 2;
  const cutBar = snapBar(bar, store.view.snap);
  const here = `bar ${fmtBar(cutBar)}`;
  return [
    { label: `Split here (${here})`, shortcut: 'Alt-click', onClick: () => store.splitAt(cutBar) },
    { label: 'Split at playhead', shortcut: 'B', onClick: () => splitAtPlayhead(store, playState().t) },
    '-',
    { label: 'Go to clip start', onClick: () => seek(clipStartTime(clip)) },
    '-',
    { label: 'Cut', shortcut: 'Ctrl X', disabled: onlyClip, onClick: () => store.cutClip(clip.id) },
    { label: 'Copy', shortcut: 'Ctrl C', onClick: () => store.copyClip(clip.id) },
    {
      label: `Paste the copied clip here (${here})`,
      disabled: !store.clipClipboard,
      onClick: () => store.pasteClip(barT(bar)),
    },
    {
      label: 'Duplicate (the copy takes its second half)',
      shortcut: 'Ctrl D',
      onClick: () => store.duplicateClip(clip.id),
    },
    '-',
    {
      label: 'Delete clip (the one before takes its place)',
      shortcut: 'Del',
      danger: true,
      disabled: onlyClip,
      onClick: () => store.deleteClip(clip.id),
    },
  ];
}
