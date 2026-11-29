import { useEffect, useState } from 'react';
import { useStudio, loadProject, studio, playState } from './store.ts';
import Toolbar from './ui/Toolbar.tsx';
import Library from './ui/Library.tsx';
import Viewer from './ui/Viewer.tsx';
import Inspector from './ui/Inspector.tsx';
import Timeline from './ui/Timeline.tsx';
import { useKeyboard } from './ui/controls.tsx';
import { setPlaying, seek, invalidateMedia } from './runtime.ts';
import { BEAT, BAR, DUR, barT } from './model/song.ts';
import { VARIANTS } from './model/project.ts';
import type { Jobs, MediaItem, Variant } from './model/types.ts';
import { errMsg } from './util.ts';

const isVariant = (v: string | null): v is Variant => v != null && v in VARIANTS;

export default function App() {
  const project = useStudio(s => s.project),
    [boot, setBoot] = useState('Loading media…');
  useEffect(() => {
    (async () => {
      try {
        const media = (await fetch('/api/media')
          .then(res => (res.ok ? res.json() : fetch('/assets/media.json').then(f => f.json())))
          .catch(() => fetch('/assets/media.json').then(f => f.json()))) as MediaItem[];
        const v = localStorage.getItem('wyhi-studio3-variant'),
          { p, from } = loadProject(
            isVariant(v) ? v : 'wyhi',
            media.map(m => m.id),
          );
        studio().init(p, media);
        studio().setStatus(
          from === 'v2' ? 'Brought your studio v2 edit over (its Speed column is now the Wind track).' : '',
        );
        setBoot('');
      } catch (e) {
        setBoot('Could not start: ' + errMsg(e));
      }
    })();
  }, []);
  /* AI depth jobs for imported media: depth maps (photos), RGB-D clips (videos) */
  useEffect(() => {
    const id = setInterval(async () => {
      try {
        const j = (await fetch('/api/jobs').then(r => r.json())) as Jobs,
          prev = studio().jobs,
          changed = (to: Jobs[string]) => Object.keys(j).filter(k => j[k] === to && prev[k] && prev[k] !== to),
          done = changed('ready'),
          failed = changed('error');
        if (JSON.stringify(j) !== JSON.stringify(prev)) studio().setJobs(j);
        const name = (ids: string[]) => ids.map(k => studio().media.find(m => m.id === k)?.label ?? k).join(', ');
        if (done.length) {
          const media = (await fetch('/api/media').then(r => r.json())) as MediaItem[];
          studio().setMedia(media);
          invalidateMedia(done);
          studio().setStatus(`AI depth ready for ${name(done)}.`);
        }
        if (failed.length)
          studio().setStatus(
            `Making the AI depth failed for ${name(failed)}. Click its badge in the library to retry.`,
          );
      } catch {
        /* server without /api */
      }
    }, 2000);
    return () => clearInterval(id);
  }, []);
  useKeyboard(e => {
    const S = studio(),
      P = playState(),
      proj = S.project;
    if (!proj) return null; // still loading
    const k = e.key.toLowerCase(),
      mod = e.ctrlKey || e.metaKey,
      keyIds = S.selection.kind === 'key' ? S.selection.ids : [];
    /* keyframes: F9 easy ease (Shift = ease in, Ctrl+Shift = ease out), Ctrl+C / Ctrl+V, Alt+arrows nudge, [ and ] jump between keys */
    if (e.code === 'F9' && keyIds.length)
      return () => S.setKeysEase(keyIds, mod && e.shiftKey ? 'out' : e.shiftKey ? 'in' : 'easy');
    /* copy one keyframe's value, paste it onto the selected keyframes (Ctrl+Alt+C / Ctrl+Alt+V) */
    if (mod && e.altKey && k === 'c' && keyIds.length)
      return () => {
        const c = S.copyKeyValue(keyIds[0]);
        if (c)
          S.setStatus(
            `Copied value ${Math.round(c.v * 100) / 100} — Ctrl+Alt+V pastes it onto the selected keyframes.`,
          );
      };
    if (mod && e.altKey && k === 'v' && keyIds.length && S.valueClipboard)
      return () => S.pasteKeyValue(keyIds, 'value');
    if (mod && k === 'c' && keyIds.length)
      return () => {
        const n = S.copyKeys(keyIds);
        S.setStatus(`Copied ${n} keyframe${n > 1 ? 's' : ''} — Ctrl+V pastes at the playhead.`);
      };
    if (mod && k === 'v' && S.keyClipboard) return () => S.pasteKeys(P.t);
    const focusKeys = proj.anim[S.focusParam];
    if (mod && k === 'a' && focusKeys)
      return () =>
        S.selectKeys(
          focusKeys.map(x => x.id),
          S.focusParam,
        );
    if (mod && k === 'z') return e.shiftKey ? S.redo : S.undo;
    if (mod && k === 'y') return S.redo;
    if (mod) return null;
    if (e.altKey && keyIds.length && (e.code === 'ArrowLeft' || e.code === 'ArrowRight'))
      return () => S.nudgeKeys(keyIds, (e.code === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : 0.25));
    if (e.key === '[' || e.key === ']')
      return () => {
        const t = S.keyNav(S.focusParam, P.t, e.key === '[' ? -1 : 1);
        if (t != null) seek(t);
      };
    if (e.code === 'Escape' && S.view.blade) return () => S.setView({ blade: false });
    if (e.code === 'Escape' && keyIds.length) return () => S.selectKeys([], null);
    if (e.code === 'Space') return () => setPlaying(!P.playing);
    if (e.code === 'ArrowLeft') return () => seek(P.t - (e.shiftKey ? BAR : BEAT));
    if (e.code === 'ArrowRight') return () => seek(P.t + (e.shiftKey ? BAR : BEAT));
    if (e.code === 'ArrowUp')
      return () => {
        const cuts = [0, ...proj.clips.slice(1).map(c => barT(c.start))];
        seek([...cuts].reverse().find(c => c < P.t - 0.05) ?? 0);
      };
    if (e.code === 'ArrowDown')
      return () => {
        const cuts = proj.clips.slice(1).map(c => barT(c.start));
        seek(cuts.find(c => c > P.t + 0.05) ?? DUR - 0.01);
      };
    if (e.code === 'Home') return () => seek(0);
    if (e.code === 'End') return () => seek(DUR - 0.05);
    if (k === 'b') return () => S.splitAt(P.t);
    if (k === 'c') return () => S.setView({ blade: !S.view.blade }); // cut tool: click a clip to split it there
    if (e.code === 'Delete' || e.code === 'Backspace') {
      const sel = S.selection;
      if (sel.kind === 'emitter') return () => S.deleteEmitter(sel.id);
      if (sel.kind === 'key') return () => S.deleteKeys(sel.ids);
      if (sel.kind === 'clip' && sel.id) {
        const id = sel.id;
        return () => S.deleteClip(id);
      }
    }
    if (k === 'k') return () => S.toggleKey(S.focusParam, P.t);
    return null;
  });
  const view = useStudio(s => s.view),
    status = useStudio(s => s.status),
    error = useStudio(s => s.error);
  useEffect(() => {
    if (!status) return;
    const id = setTimeout(() => studio().setStatus(''), 5000);
    return () => clearTimeout(id);
  }, [status]);
  const variant = project ? project.variant : null;
  useEffect(() => {
    document.documentElement.style.setProperty('--accent', variant ? VARIANTS[variant].hex : '#ff2a3d');
  }, [variant]);
  if (!project)
    return (
      <div className="empty" style={{ padding: 30 }}>
        {boot}
      </div>
    );
  return (
    <div
      className={'app' + (view.showLibrary ? '' : ' nolib') + (view.showInspector ? '' : ' noins')}
      style={{ '--tlh': (view.tlh || 340) + 'px' }}
    >
      <Toolbar />
      {view.showLibrary ? <Library /> : <div />}
      <Viewer />
      {view.showInspector ? <Inspector /> : <div />}
      <Timeline />
      {(status || error) && <div className={'toast' + (error ? ' err' : '')}>{error || status}</div>}
    </div>
  );
}
