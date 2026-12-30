import { studio, playState, currentProject, findKey } from '../../store.ts';
import { paramSpec } from '../../model/project.ts';
import { barT, fmtBar } from '../../model/song.ts';
import type { MenuEntry } from '../controls/context-menu.tsx';
import { formatValue, paramLabel } from './labels.ts';

const countLabel = (count: number) => (count > 1 ? `${count} keys` : 'key');

export const keyMenu = (ids: string[], target: string): MenuEntry[] => {
  const clipboard = studio().valueClipboard;
  const targetKey = target ? findKey(currentProject(), target) : null;
  const clipboardSpec = clipboard ? paramSpec(clipboard.path) : null;
  return [
    { label: `Cut ${countLabel(ids.length)}`, shortcut: 'Ctrl+X', onClick: () => studio().cutKeys(ids) },
    { label: `Copy ${countLabel(ids.length)}`, shortcut: 'Ctrl+C', onClick: () => studio().copyKeys(ids) },
    { label: `Duplicate ${countLabel(ids.length)}`, shortcut: 'Ctrl+D', onClick: () => studio().duplicateKeys(ids) },
    {
      label: 'Paste at playhead',
      shortcut: 'Ctrl+V',
      disabled: !studio().keyClipboard,
      onClick: () => studio().pasteKeys(playState().t),
    },
    '-',
    { label: 'Easy ease', shortcut: 'F9', onClick: () => studio().setKeysEase(ids, 'easy') },
    { label: 'Smooth through', onClick: () => studio().smoothKeys(ids) },
    { label: 'Ease in', shortcut: '⇧F9', onClick: () => studio().setKeysEase(ids, 'in') },
    { label: 'Ease out', shortcut: '⌃⇧F9', onClick: () => studio().setKeysEase(ids, 'out') },
    { label: 'Linear', onClick: () => studio().setKeysEase(ids, 'linear') },
    { label: 'Hold', onClick: () => studio().setKeysEase(ids, 'hold') },
    '-',
    {
      label: targetKey ? `Copy value (${formatValue(targetKey.k.v, paramSpec(targetKey.path))})` : 'Copy value',
      shortcut: 'Ctrl+Alt+C',
      disabled: !targetKey,
      onClick: () => studio().copyKeyValue(target),
    },
    {
      label: clipboard
        ? `Paste value (${formatValue(clipboard.v, clipboardSpec)}) onto ${ids.length > 1 ? ids.length + ' keys' : 'this key'}`
        : 'Paste value',
      shortcut: 'Ctrl+Alt+V',
      disabled: !clipboard,
      onClick: () => studio().pasteKeyValue(ids, 'value'),
    },
    { label: 'Paste ease only', disabled: !clipboard, onClick: () => studio().pasteKeyValue(ids, 'ease') },
    '-',
    {
      label: `Delete ${countLabel(ids.length)}`,
      shortcut: 'Del',
      danger: true,
      onClick: () => studio().deleteKeys(ids),
    },
  ];
};

export const emptyTrackMenu = (bar: number, path: string): MenuEntry[] => {
  const store = studio();
  const clipboard = store.keyClipboard;
  const project = currentProject();
  const label = paramLabel(project, path);
  const sourcePaths = new Set((clipboard ?? []).map(entry => entry.path));
  const singleSource = sourcePaths.size === 1 ? [...sourcePaths][0] : null;
  const ontoOther = singleSource !== null && singleSource !== path && !!paramSpec(path)?.anim;
  const trackKeys = project.anim[path]?.length ?? 0;
  return [
    {
      label: `Paste here (bar ${fmtBar(bar)})`,
      shortcut: 'Ctrl+V',
      disabled: !clipboard,
      onClick: () => store.pasteKeys(barT(bar)),
    },
    ...(ontoOther
      ? [
          {
            label: `Paste onto ${label} here`,
            onClick: () => store.pasteKeys(barT(bar), path),
          },
        ]
      : []),
    '-',
    {
      label: `Select all keys on ${label}`,
      disabled: !trackKeys,
      onClick: () => store.selectAllKeys(path),
    },
    { label: 'Select all keys', shortcut: 'Ctrl+A', onClick: () => store.selectAllKeys() },
  ];
};
