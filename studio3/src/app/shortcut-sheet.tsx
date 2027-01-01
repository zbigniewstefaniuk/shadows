import { useRef } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { useStudio } from '../store.ts';

interface Shortcut {
  keys: string;
  action: string;
}
interface ShortcutGroup {
  title: string;
  shortcuts: Shortcut[];
}
const GROUPS: ShortcutGroup[] = [
  {
    title: 'Playback',
    shortcuts: [
      { keys: 'Space', action: 'Play / pause' },
      { keys: '← →', action: 'Back / forward one beat (Shift: one bar)' },
      { keys: '↑ ↓', action: 'Previous / next cut' },
      { keys: 'Home  End', action: 'Start / end of the song' },
      { keys: 'L', action: 'Loop the selected clip (again: play through)' },
      { keys: 'F', action: 'Cinema mode (Esc leaves it)' },
      { keys: 'G', action: 'Safe-zone guides' },
      { keys: 'H', action: 'Physics overlay in the viewer' },
    ],
  },
  {
    title: 'Editing',
    shortcuts: [
      { keys: 'Click a clip', action: 'Select it and show it in the preview' },
      { keys: 'B', action: 'Split the clip at the playhead' },
      { keys: 'C', action: 'Cut tool (Esc leaves it) · Alt-click cuts without it' },
      { keys: 'Delete', action: 'Delete the selected clip, emitter or keyframes' },
      { keys: 'Ctrl C  Ctrl X  Ctrl V', action: 'Copy / cut the selected clip / paste it at the playhead' },
      { keys: 'Ctrl D', action: 'Duplicate the selected clip (the copy takes its second half)' },
      { keys: 'N', action: 'Snapping on / off' },
      { keys: 'Shift Z', action: 'Show the whole song' },
      { keys: 'Ctrl Z', action: 'Undo' },
      { keys: 'Ctrl Shift Z  Ctrl Y', action: 'Redo' },
    ],
  },
  {
    title: 'Keyframes',
    shortcuts: [
      { keys: 'K', action: 'Add or remove a key for the graphed setting' },
      { keys: 'Shift K', action: 'Auto-key on / off: every change adds a key at the playhead' },
      { keys: '[ ]', action: 'Previous / next key' },
      { keys: 'Alt ← →', action: 'Nudge the selected keys (Shift: a whole beat)' },
      { keys: 'F9', action: 'Easy ease (Shift: in · Ctrl Shift: out)' },
      { keys: 'Ctrl C  Ctrl V', action: 'Copy keys / paste at the playhead' },
      { keys: 'Ctrl X', action: 'Cut the selected keys' },
      { keys: 'Ctrl D', action: 'Duplicate the selected keys right after themselves' },
      { keys: 'Ctrl Alt C  Ctrl Alt V', action: 'Copy one value / paste it onto the selected keys' },
      { keys: 'Ctrl A', action: 'Select every key' },
    ],
  },
  {
    title: 'Mouse',
    shortcuts: [
      { keys: 'Drag a setting name', action: 'Scrub its value' },
      { keys: 'Double-click a setting name', action: 'Back to its default' },
      { keys: 'Ctrl + wheel', action: 'Zoom the timeline' },
      { keys: 'Drag a clip onto another', action: 'Swap them; the cuts stay on the music' },
      { keys: 'Drag a clip between two', action: 'Move it there with its length and motion' },
      { keys: 'Drag a photo onto a clip', action: 'Put it in that clip' },
      { keys: 'Drag a clip or photo up to Layers', action: 'Put it on a new layer above the others' },
      { keys: 'Drag a video’s sound', action: 'Slide the video under its clip to match the song' },
      { keys: 'Click a setting’s key strip', action: 'Go there (double-click adds a key, drag moves one)' },
      { keys: 'Right-click a setting', action: 'Keys at both ends, only this clip, back to default' },
      { keys: 'Drag a photo to a clip’s edge', action: 'Add a new clip there' },
      { keys: 'Drag a transition’s end', action: 'Change its length' },
      { keys: 'Drag on the Keyframes lane', action: 'Select keys across tracks (Shift adds)' },
      { keys: 'Ctrl-click a key', action: 'Add it to or take it out of the selection' },
      { keys: 'Drag the blue bar’s ends', action: 'Stretch the selected keys in time' },
      { keys: 'Right-click empty track', action: 'Paste here, or onto this setting' },
      { keys: 'Drag a graph handle', action: 'Shape the curve (Alt splits, Shift keeps the speed)' },
      { keys: 'Alt + wheel on the graph', action: 'Zoom the graph vertically' },
      { keys: 'Drag near the edge', action: 'Scrolls the timeline' },
    ],
  },
];

export function ShortcutSheet() {
  const sheetRef = useRef<HTMLDivElement>(null);
  const open = useStudio(s => !!s.view.help);
  const setView = useStudio(s => s.setView);
  if (!open) return null;
  return (
    <Dialog.Root
      open
      onOpenChange={o => {
        if (!o) setView({ help: false });
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="scrim" />
        <Dialog.Popup ref={sheetRef} className="sheet keys-sheet" initialFocus={sheetRef}>
          <Dialog.Title className="sheet-title">Keyboard shortcuts</Dialog.Title>
          <div className="keys-grid">
            {GROUPS.map(({ title, shortcuts }) => (
              <section key={title}>
                <h4>{title}</h4>
                {shortcuts.map(({ keys, action }) => (
                  <div key={keys} className="keys-row">
                    <span className="keys">
                      {title === 'Mouse' ? (
                        <span className="keys-text">{keys}</span>
                      ) : (
                        keys.split(/\s{2}/).map(alt => (
                          <span key={alt} className="keys-alt">
                            {alt.split(' ').map(part => (
                              <kbd key={part}>{part}</kbd>
                            ))}
                          </span>
                        ))
                      )}
                    </span>
                    <span className="keys-what">{action}</span>
                  </div>
                ))}
              </section>
            ))}
          </div>
          <div className="actions">
            <Dialog.Close className="tb prominent">Done</Dialog.Close>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
