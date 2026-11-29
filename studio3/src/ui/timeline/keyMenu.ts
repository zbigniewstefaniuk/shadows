/* the keyframe context menu (shared by the graph, air and overview lanes) */
import { studio, playState, currentProject, findKey } from '../../store.ts';
import { paramSpec } from '../../model/project.ts';
import type { MenuEntry } from '../controls/ContextMenu.tsx';
import { formatValue } from './labels.ts';

/** menu items for the keys `ids`; `target` is the key that was right-clicked */
export const keyMenu = (ids: string[], target: string): MenuEntry[] => {
  const clipboard = studio().valueClipboard,
    targetKey = target ? findKey(currentProject(), target) : null,
    clipboardSpec = clipboard ? paramSpec(clipboard.path) : null;
  return [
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
    { label: 'Paste value + ease', disabled: !clipboard, onClick: () => studio().pasteKeyValue(ids, 'both') },
    '-',
    { label: 'Easy Ease', shortcut: 'F9', onClick: () => studio().setKeysEase(ids, 'easy') },
    { label: 'Ease In', shortcut: '⇧F9', onClick: () => studio().setKeysEase(ids, 'in') },
    { label: 'Ease Out', shortcut: '⌃⇧F9', onClick: () => studio().setKeysEase(ids, 'out') },
    { label: 'Smooth', onClick: () => studio().setKeysEase(ids, 'smooth') },
    { label: 'Linear', onClick: () => studio().setKeysEase(ids, 'linear') },
    { label: 'Hold', onClick: () => studio().setKeysEase(ids, 'hold') },
    '-',
    { label: 'Copy keyframes', shortcut: 'Ctrl+C', onClick: () => studio().copyKeys(ids) },
    { label: 'Paste keyframes at playhead', shortcut: 'Ctrl+V', onClick: () => studio().pasteKeys(playState().t) },
    '-',
    {
      label: `Delete ${ids.length > 1 ? ids.length + ' keys' : 'key'}`,
      shortcut: 'Del',
      danger: true,
      onClick: () => studio().deleteKeys(ids),
    },
  ];
};
