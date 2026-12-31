import type { PlayState, StudioState } from '../store.ts';
import { clipShownAt, findClip, layerOf, shownClips } from '../model/layers.ts';
import { pathOnClip } from '../model/own-settings.ts';
import type { Project } from '../model/types.ts';
import { setPlaying, seek } from '../runtime.ts';
import { BEAT, BAR, DUR, barT, snapBar, tBar } from '../model/song.ts';

type ShortcutAction = () => void;

interface Press {
  e: KeyboardEvent;
  k: string;
  studio: StudioState;
  play: PlayState;
  proj: Project;
  keyIds: string[];
  clipId: string | null;
}

export function shortcutFor(e: KeyboardEvent, studio: StudioState, play: PlayState): ShortcutAction | null {
  const proj = studio.project;
  if (!proj) return null;
  const mod = e.ctrlKey || e.metaKey;
  const keyIds = studio.selection.kind === 'key' ? studio.selection.ids : [];
  const clipId = studio.selection.kind === 'clip' ? studio.selection.id : null;
  if (e.code === 'F9' && keyIds.length)
    return () => studio.setKeysEase(keyIds, mod && e.shiftKey ? 'out' : e.shiftKey ? 'in' : 'easy');
  const press: Press = { e, k: e.key.toLowerCase(), studio, play, proj, keyIds, clipId };
  return mod ? commandShortcut(press) : plainShortcut(press);
}

function commandShortcut({ e, k, studio, play, proj, keyIds, clipId }: Press): ShortcutAction | null {
  if (e.altKey && k === 'c' && keyIds.length)
    return () => {
      const c = studio.copyKeyValue(keyIds[0]);
      if (c)
        studio.setStatus(
          `Copied value ${Math.round(c.v * 100) / 100} — Ctrl+Alt+V pastes it onto the selected keyframes.`,
        );
    };
  if (e.altKey && k === 'v' && keyIds.length && studio.valueClipboard)
    return () => studio.pasteKeyValue(keyIds, 'value');
  if (k === 'c' && keyIds.length)
    return () => {
      const n = studio.copyKeys(keyIds);
      studio.setStatus(`Copied ${n} keyframe${n > 1 ? 's' : ''} — Ctrl+V pastes at the playhead.`);
    };
  if (k === 'x' && keyIds.length)
    return () => {
      const n = studio.cutKeys(keyIds);
      studio.setStatus(`Cut ${n} keyframe${n > 1 ? 's' : ''} — Ctrl+V pastes them at the playhead.`);
    };
  if (k === 'd' && keyIds.length) return () => studio.duplicateKeys(keyIds);
  if (k === 'c' && clipId)
    return () => {
      studio.copyClip(clipId);
      studio.setStatus('Copied the clip with its motion — Ctrl+V puts it at the playhead.');
    };
  if (k === 'x' && clipId && (proj.clips.length > 1 || layerOf(proj, clipId)))
    return () => {
      studio.cutClip(clipId);
      studio.setStatus('Cut the clip with its motion — Ctrl+V puts it at the playhead.');
    };
  if (k === 'd' && clipId) return () => studio.duplicateClip(clipId);
  if (k === 'v' && studio.clipClipboard) return () => studio.pasteClip(play.t);
  if (k === 'v' && studio.keyClipboard) return () => studio.pasteKeys(play.t);
  if (k === 'a' && Object.keys(proj.anim).length)
    return () => {
      const n = studio.selectAllKeys();
      studio.setStatus(`Selected all ${n} keyframes.`);
    };
  if (k === 'z') return e.shiftKey ? studio.redo : studio.undo;
  if (k === 'y') return studio.redo;
  return null;
}

function plainShortcut({ e, k, studio, play, proj, keyIds }: Press): ShortcutAction | null {
  if (e.altKey && keyIds.length && (e.code === 'ArrowLeft' || e.code === 'ArrowRight'))
    return () => studio.nudgeKeys(keyIds, (e.code === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : 0.25));
  if (e.key === '[' || e.key === ']')
    return () => {
      const t = studio.keyNav(focusedPath(studio, play.t), play.t, e.key === '[' ? -1 : 1);
      if (t != null) seek(t);
    };
  if (e.code === 'Escape' && studio.view.cinema) return () => studio.setView({ cinema: false });
  if (e.code === 'Escape' && studio.view.picking) return () => studio.setView({ picking: null });
  if (e.code === 'Escape' && studio.view.tool === 'cut') return () => studio.setView({ tool: 'select' });
  if (e.code === 'Escape' && keyIds.length) return () => studio.selectKeys([], null);
  if (e.code === 'Space') return () => setPlaying(!play.playing);
  if (e.code === 'ArrowLeft') return () => seek(play.t - (e.shiftKey ? BAR : BEAT));
  if (e.code === 'ArrowRight') return () => seek(play.t + (e.shiftKey ? BAR : BEAT));
  if (e.code === 'ArrowUp') return () => seek([0, ...cutTimes(proj)].reverse().find(c => c < play.t - 0.05) ?? 0);
  if (e.code === 'ArrowDown') return () => seek(cutTimes(proj).find(c => c > play.t + 0.05) ?? DUR - 0.01);
  if (e.code === 'Home') return () => seek(0);
  if (e.code === 'End') return () => seek(DUR - 0.05);
  if (e.key === '?') return () => studio.setView({ help: true });
  if (k === 'f') return () => studio.setView({ cinema: !studio.view.cinema });
  if (k === 'l') return () => toggleLoop(studio, play.t);
  if (k === 'g') return () => studio.setView({ safe: !studio.view.safe });
  if (k === 'n') return () => toggleSnap(studio);
  if (k === 'z' && e.shiftKey) return () => studio.setView({ pxPerBar: 0 });
  if (k === 'h' && !e.altKey) return () => studio.setView({ hud: !studio.view.hud });
  if (k === 'b') return () => splitAtPlayhead(studio, play.t);
  if (k === 'c') return () => studio.setView({ tool: studio.view.tool === 'cut' ? 'select' : 'cut' });
  if (e.code === 'Delete' || e.code === 'Backspace') return deleteSelection(studio);
  if (k === 'k' && e.shiftKey) return () => toggleKeying(studio);
  if (k === 'k') return () => studio.toggleKey(focusedPath(studio, play.t), play.t);
  return null;
}

export function toggleLoop(studio: StudioState, t: number) {
  if (studio.view.loop) {
    studio.setView({ loop: null });
    return;
  }
  const { project, selection } = studio;
  if (!project) return;
  const bar = tBar(t);
  const selected = selection.kind === 'clip' ? findClip(project, selection.id) : undefined;
  const clip = selected ?? clipShownAt(project, bar);
  studio.setView({ loop: { a: clip.start, b: clip.end } });
  if (bar < clip.start || bar >= clip.end) seek(barT(Math.max(clip.start, tBar(0))) + 0.01);
}
export function splitAtPlayhead({ project, selection, view, splitAt }: StudioState, t: number) {
  const bar = snapBar(tBar(t), view.snap);
  const selected = project && selection.kind === 'clip' ? findClip(project, selection.id) : undefined;
  splitAt(bar, selected && selected.start < bar && bar < selected.end ? selected.id : undefined);
}
export function toggleSnap(studio: StudioState) {
  const { snap, snapGrid } = studio.view;
  if (snap === 'off') studio.setView({ snap: snapGrid ?? 'beat' });
  else studio.setView({ snap: 'off', snapGrid: snap });
}

function focusedPath({ focusParam, project, selection }: StudioState, t: number) {
  if (!project || selection.kind === 'key') return focusParam;
  const selected = selection.kind === 'clip' ? findClip(project, selection.id) : undefined;
  return pathOnClip(project, selected ?? clipShownAt(project, tBar(t)), focusParam);
}

export const toggleKeying = ({ view, setView }: StudioState) =>
  setView({ keying: view.keying === 'auto' ? 'manual' : 'auto' });

export const cutTimes = (proj: Project) =>
  shownClips(proj)
    .slice(1)
    .map(c => barT(c.start));

function deleteSelection(studio: StudioState): ShortcutAction | null {
  const sel = studio.selection;
  if (sel.kind === 'emitter') return () => studio.deleteEmitter(sel.id);
  if (sel.kind === 'key') return () => studio.deleteKeys(sel.ids);
  if (sel.kind === 'clip' && sel.id) {
    const id = sel.id;
    return () => studio.deleteClip(id);
  }
  return null;
}
