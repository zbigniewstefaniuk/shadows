import { INSIDE_CLIP_S } from '../../../constants.ts';
import { BAR_START, barT, fmtBar, snapBar } from '../../../model/song.ts';
import type { Clip } from '../../../model/types.ts';
import { seek } from '../../../runtime.ts';
import { splitAtPlayhead } from '../../../app/shortcuts.ts';
import { currentProject, playState, studio } from '../../../store.ts';
import type { MenuEntry } from '../../controls/context-menu.tsx';

export const clipStartTime = (clip: Clip) => barT(Math.max(clip.start, BAR_START)) + INSIDE_CLIP_S;

interface ClipPlaceMenu {
  onlyClip: boolean;
  duplicate: string;
  remove: string;
  move: MenuEntry[];
}

function clipMenu(clip: Clip, bar: number, { onlyClip, duplicate, remove, move }: ClipPlaceMenu): MenuEntry[] {
  const store = studio();
  const cutBar = snapBar(bar, store.view.snap);
  const here = `bar ${fmtBar(cutBar)}`;
  return [
    { label: `Split here (${here})`, shortcut: 'Alt-click', onClick: () => store.splitAt(cutBar, clip.id) },
    { label: 'Split at playhead', shortcut: 'B', onClick: () => splitAtPlayhead(studio(), playState().t) },
    '-',
    ...move,
    { label: 'Go to clip start', onClick: () => seek(clipStartTime(clip)) },
    '-',
    { label: 'Cut', shortcut: 'Ctrl X', disabled: onlyClip, onClick: () => store.cutClip(clip.id) },
    { label: 'Copy', shortcut: 'Ctrl C', onClick: () => store.copyClip(clip.id) },
    {
      label: `Paste the copied clip here (${here})`,
      disabled: !store.clipClipboard,
      onClick: () => store.pasteClip(barT(bar)),
    },
    { label: duplicate, shortcut: 'Ctrl D', onClick: () => store.duplicateClip(clip.id) },
    '-',
    {
      label: remove,
      shortcut: 'Del',
      danger: true,
      disabled: onlyClip,
      onClick: () => store.deleteClip(clip.id),
    },
  ];
}

export function mainClipMenu(clip: Clip, bar: number): MenuEntry[] {
  const onlyClip = currentProject().clips.length < 2;
  return clipMenu(clip, bar, {
    onlyClip,
    duplicate: 'Duplicate (the copy takes its second half)',
    remove: 'Delete clip (the one before takes its place)',
    move: [
      {
        label: 'Move to its own layer',
        disabled: onlyClip,
        onClick: () => studio().liftClip(clip.id, clip.start, null),
      },
    ],
  });
}

export const layerClipMenu = (clip: Clip, bar: number): MenuEntry[] =>
  clipMenu(clip, bar, {
    onlyClip: false,
    duplicate: 'Duplicate (right after this one)',
    remove: 'Delete clip (what is below shows again)',
    move: [
      { label: 'Put into the main lane here', onClick: () => studio().lowerClip(clip.id, clip.start) },
      { label: 'Move to a new layer', onClick: () => studio().moveLayerClip(clip.id, clip.start, null) },
    ],
  });
