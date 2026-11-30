/* Global keyboard shortcuts as a plain keymap: (key press, studio state, play state) → the action to run, or null. */
import type { PlayState, StudioState } from '../store.ts';
import type { Project } from '../model/types.ts';
import { setPlaying, seek } from '../runtime.ts';
import { BEAT, BAR, DUR, barT, tBar } from '../model/song.ts';

export type ShortcutAction = () => void;

/** one key press with the state snapshots taken when it happened */
interface Press {
  e: KeyboardEvent;
  /** `e.key`, lower-cased */
  k: string;
  S: StudioState;
  P: PlayState;
  proj: Project;
  /** the selected keyframes (empty unless keyframes are selected) */
  keyIds: string[];
}

/** the action a key press triggers right now, or null to leave the key to the browser */
export function shortcutFor(e: KeyboardEvent, S: StudioState, P: PlayState): ShortcutAction | null {
  const proj = S.project;
  if (!proj) return null; // still loading
  const mod = e.ctrlKey || e.metaKey,
    keyIds = S.selection.kind === 'key' ? S.selection.ids : [];
  /* keyframes: F9 easy ease (Shift = ease in, Ctrl+Shift = ease out), Ctrl+C / Ctrl+V, Alt+arrows nudge, [ and ] jump between keys */
  if (e.code === 'F9' && keyIds.length)
    return () => S.setKeysEase(keyIds, mod && e.shiftKey ? 'out' : e.shiftKey ? 'in' : 'easy');
  const press: Press = { e, k: e.key.toLowerCase(), S, P, proj, keyIds };
  return mod ? commandShortcut(press) : plainShortcut(press);
}

/** Ctrl/Cmd + key: keyframe clipboard, select all, undo / redo */
function commandShortcut({ e, k, S, P, proj, keyIds }: Press): ShortcutAction | null {
  /* copy one keyframe's value, paste it onto the selected keyframes (Ctrl+Alt+C / Ctrl+Alt+V) */
  if (e.altKey && k === 'c' && keyIds.length)
    return () => {
      const c = S.copyKeyValue(keyIds[0]);
      if (c)
        S.setStatus(`Copied value ${Math.round(c.v * 100) / 100} — Ctrl+Alt+V pastes it onto the selected keyframes.`);
    };
  if (e.altKey && k === 'v' && keyIds.length && S.valueClipboard) return () => S.pasteKeyValue(keyIds, 'value');
  if (k === 'c' && keyIds.length)
    return () => {
      const n = S.copyKeys(keyIds);
      S.setStatus(`Copied ${n} keyframe${n > 1 ? 's' : ''} — Ctrl+V pastes at the playhead.`);
    };
  if (k === 'v' && S.keyClipboard) return () => S.pasteKeys(P.t);
  const focusKeys = proj.anim[S.focusParam];
  if (k === 'a' && focusKeys)
    return () =>
      S.selectKeys(
        focusKeys.map(x => x.id),
        S.focusParam,
      );
  if (k === 'z') return e.shiftKey ? S.redo : S.undo;
  if (k === 'y') return S.redo;
  return null;
}

/** keys without Ctrl/Cmd: keyframe nudge and jumps, transport, cut tool, delete, add key */
function plainShortcut({ e, k, S, P, proj, keyIds }: Press): ShortcutAction | null {
  if (e.altKey && keyIds.length && (e.code === 'ArrowLeft' || e.code === 'ArrowRight'))
    return () => S.nudgeKeys(keyIds, (e.code === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : 0.25));
  if (e.key === '[' || e.key === ']')
    return () => {
      const t = S.keyNav(S.focusParam, P.t, e.key === '[' ? -1 : 1);
      if (t != null) seek(t);
    };
  if (e.code === 'Escape' && S.view.cinema) return () => S.setView({ cinema: false });
  if (e.code === 'Escape' && S.view.blade) return () => S.setView({ blade: false });
  if (e.code === 'Escape' && keyIds.length) return () => S.selectKeys([], null);
  if (e.code === 'Space') return () => setPlaying(!P.playing);
  if (e.code === 'ArrowLeft') return () => seek(P.t - (e.shiftKey ? BAR : BEAT));
  if (e.code === 'ArrowRight') return () => seek(P.t + (e.shiftKey ? BAR : BEAT));
  if (e.code === 'ArrowUp') return () => seek([0, ...cutTimes(proj)].reverse().find(c => c < P.t - 0.05) ?? 0);
  if (e.code === 'ArrowDown') return () => seek(cutTimes(proj).find(c => c > P.t + 0.05) ?? DUR - 0.01);
  if (e.code === 'Home') return () => seek(0);
  if (e.code === 'End') return () => seek(DUR - 0.05);
  if (e.key === '?') return () => S.setView({ help: true });
  if (k === 'f') return () => S.setView({ cinema: !S.view.cinema });
  if (k === 'l') return () => toggleLoop(S, P.t);
  if (k === 'g') return () => S.setView({ safe: !S.view.safe });
  if (k === 'n') return () => toggleSnap(S);
  if (k === 'z' && e.shiftKey) return () => S.setView({ pxPerBar: 0 });
  if (k === 'h' && !e.altKey) return () => S.setView({ hud: !S.view.hud });
  if (k === 'b') return () => S.splitAt(P.t);
  if (k === 'c') return () => S.setView({ blade: !S.view.blade }); // cut tool: click a clip to split it there
  if (e.code === 'Delete' || e.code === 'Backspace') return deleteSelection(S);
  if (k === 'k') return () => S.toggleKey(S.focusParam, P.t);
  return null;
}

/** loop the selected clip (or the one under the playhead); again: play through */
export function toggleLoop(S: StudioState, t: number) {
  if (S.view.loop) {
    S.setView({ loop: null });
    return;
  }
  const clips = S.project?.clips ?? [],
    selection = S.selection,
    sel = selection.kind === 'clip' ? clips.find(c => c.id === selection.id) : undefined,
    bar = tBar(t),
    clip = sel ?? clips.find(c => bar < c.end) ?? clips[clips.length - 1];
  if (!clip) return;
  S.setView({ loop: { a: clip.start, b: clip.end } });
  if (bar < clip.start || bar >= clip.end) seek(barT(Math.max(clip.start, tBar(0))) + 0.01);
}
/** the magnet: snapping off, or back on to the grid it had */
export function toggleSnap(S: StudioState) {
  const { snap, snapGrid } = S.view;
  if (snap === 'off') S.setView({ snap: snapGrid ?? 'beat' });
  else S.setView({ snap: 'off', snapGrid: snap });
}

/** seconds of every cut between clips */
const cutTimes = (proj: Project) => proj.clips.slice(1).map(c => barT(c.start));

function deleteSelection(S: StudioState): ShortcutAction | null {
  const sel = S.selection;
  if (sel.kind === 'emitter') return () => S.deleteEmitter(sel.id);
  if (sel.kind === 'key') return () => S.deleteKeys(sel.ids);
  if (sel.kind === 'clip' && sel.id) {
    const id = sel.id;
    return () => S.deleteClip(id);
  }
  return null;
}
