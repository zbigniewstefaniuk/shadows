/* The keyboard shortcut sheet (press ?): every shortcut the studio has, grouped by what you are doing. */
import { Dialog } from '@base-ui/react/dialog';
import { useStudio } from '../store.ts';

const GROUPS: [title: string, keys: [keys: string, what: string][]][] = [
  [
    'Playback',
    [
      ['Space', 'Play / pause'],
      ['← →', 'Back / forward one beat (Shift: one bar)'],
      ['↑ ↓', 'Previous / next cut'],
      ['Home  End', 'Start / end of the song'],
      ['L', 'Loop the selected clip (again: play through)'],
      ['F', 'Cinema mode (Esc leaves it)'],
      ['G', 'Safe-zone guides'],
      ['H', 'Physics overlay in the viewer'],
    ],
  ],
  [
    'Editing',
    [
      ['B', 'Split the clip at the playhead'],
      ['C', 'Cut tool (Esc leaves it) · Alt-click cuts without it'],
      ['Delete', 'Delete the selected clip, emitter or keyframes'],
      ['N', 'Snapping on / off'],
      ['Shift Z', 'Show the whole song'],
      ['Ctrl Z', 'Undo'],
      ['Ctrl Shift Z  Ctrl Y', 'Redo'],
    ],
  ],
  [
    'Keyframes',
    [
      ['K', 'Add or remove a key for the graphed setting'],
      ['[ ]', 'Previous / next key'],
      ['Alt ← →', 'Nudge the selected keys (Shift: a whole beat)'],
      ['F9', 'Easy ease (Shift: in · Ctrl Shift: out)'],
      ['Ctrl C  Ctrl V', 'Copy keys / paste at the playhead'],
      ['Ctrl Alt C  Ctrl Alt V', 'Copy one value / paste it onto the selected keys'],
      ['Ctrl A', 'Select every key of the graphed setting'],
    ],
  ],
  [
    'Mouse',
    [
      ['Drag a setting name', 'Scrub its value'],
      ['Double-click a setting name', 'Back to its default'],
      ['Ctrl + wheel', 'Zoom the timeline'],
      ['Drag a photo onto a clip', 'Put it in that clip'],
      ['Drag a transition’s end', 'Change its length'],
      ['Drag on the Keyframes lane', 'Select keys across tracks (Shift adds)'],
      ['Drag the blue bar’s ends', 'Stretch the selected keys in time'],
    ],
  ],
];

export function ShortcutSheet() {
  const open = useStudio(s => !!s.view.help),
    setView = useStudio(s => s.setView);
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
        <Dialog.Popup className="sheet keys-sheet">
          <Dialog.Title className="sheet-title">Keyboard shortcuts</Dialog.Title>
          <div className="keys-grid">
            {GROUPS.map(([title, keys]) => (
              <section key={title}>
                <h4>{title}</h4>
                {keys.map(([k, what]) => (
                  <div key={k} className="keys-row">
                    <span className="keys">
                      {title === 'Mouse' ? (
                        <span className="keys-text">{k}</span>
                      ) : (
                        k.split(/\s{2}/).map(alt => (
                          <span key={alt} className="keys-alt">
                            {alt.split(' ').map(part => (
                              <kbd key={part}>{part}</kbd>
                            ))}
                          </span>
                        ))
                      )}
                    </span>
                    <span className="keys-what">{what}</span>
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
