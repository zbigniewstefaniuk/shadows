import { useEffect, useState } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { useProject, useStudio, studio } from '../store.ts';
import { fetchSongs, songLength } from '../app/useBootProject.ts';
import { accentOf, templateProject } from '../model/project.ts';
import { songSections, songSeconds, type SongMap } from '../model/song.ts';
import type { ProjectMeta } from '../model/types.ts';
import {
  createProject,
  duplicateProject,
  fetchProjects,
  flushSave,
  openProject,
  removeProject,
  renameProject,
} from '../store/persistence.ts';
import { Popup } from './controls/Popup.tsx';
import { DEFAULT_ACCENT, NEW_PROJECT_NAME } from '../constants.ts';
import { errMsg } from '../util.ts';

type Step =
  | { kind: 'list' }
  | { kind: 'rename'; id: string; name: string }
  | { kind: 'remove'; project: ProjectMeta }
  | { kind: 'new'; name: string; songId: string; accent: string };

const textInput = { width: '100%', textAlign: 'left', fontFamily: 'var(--font)' } as const;

export function ProjectsSheet({ onClose }: { onClose: () => void }) {
  const current = useProject(p => p.meta);
  const media = useStudio(s => s.media);
  const [projects, setProjects] = useState<ProjectMeta[]>([]);
  const [songs, setSongs] = useState<SongMap[]>([]);
  const [step, setStep] = useState<Step>({ kind: 'list' });
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchProjects(), fetchSongs()]).then(
      ([list, library]) => {
        if (cancelled) return;
        setProjects(list.projects);
        setSongs(library);
      },
      e => setError(errMsg(e)),
    );
    return () => {
      cancelled = true;
    };
  }, []);
  const songName = (id: string) => songs.find(s => s.id === id)?.name ?? 'no song';

  const run = async (label: string, work: () => Promise<void>) => {
    setBusy(label);
    setError('');
    try {
      await work();
    } catch (e) {
      setError(errMsg(e));
    }
    setBusy('');
  };
  const open = (id: string) => run('Opening…', () => openProject(id));
  const duplicate = (project: ProjectMeta) =>
    run(`Duplicating ${project.name}…`, async () => {
      await flushSave();
      await duplicateProject(project.id);
      setProjects((await fetchProjects()).projects);
    });
  const rename = (id: string, name: string) =>
    run('Renaming…', async () => {
      if (id === current.id) {
        studio().edit(p => {
          p.meta.name = name;
        });
        await flushSave();
        setProjects((await fetchProjects()).projects);
      } else setProjects((await renameProject(id, name)).projects);
      setStep({ kind: 'list' });
    });
  const remove = (project: ProjectMeta) =>
    run(`Removing ${project.name}…`, async () => {
      const { projects: left } = await removeProject(project.id);
      if (project.id === current.id) return openProject(left[0].id);
      setProjects(left);
      setStep({ kind: 'list' });
    });
  const create = (name: string, songId: string, accent: string) =>
    run(`Making ${name}…`, async () => {
      const song = songs.find(s => s.id === songId);
      if (!song) throw new Error('pick a song');
      const seconds = songSeconds(song, (await songLength(song.audio)) ?? undefined);
      const subjects = media.filter(m => m.type === 'photo' || m.type === 'video').map(m => m.id);
      const meta = { id: '', name, songId, accent: accentOf(accent) };
      await openProject(await createProject(templateProject(meta, songSections(song, seconds), subjects), []));
    });

  return (
    <Dialog.Root
      open
      onOpenChange={isOpen => {
        if (!isOpen && !busy) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="scrim" />
        <Dialog.Popup className="sheet projects-sheet">
          <Dialog.Title className="sheet-title">Projects</Dialog.Title>
          <Dialog.Description className="sheet-desc">
            Every project keeps its own edit, song and accent, saved on the studio server as you work.
          </Dialog.Description>
          {step.kind === 'new' ? (
            <>
              <div className="row">
                <div className="lab static">Name</div>
                <div className="ctl">
                  <input
                    className="num"
                    style={textInput}
                    value={step.name}
                    autoFocus
                    onChange={e => setStep({ ...step, name: e.target.value })}
                  />
                </div>
              </div>
              <div className="row">
                <div className="lab static">Song</div>
                <div className="ctl">
                  <Popup
                    value={step.songId}
                    options={Object.fromEntries(songs.map(s => [s.id, s.name]))}
                    onChange={songId => setStep({ ...step, songId })}
                  />
                </div>
              </div>
              <div className="row">
                <div className="lab static">Accent</div>
                <div className="ctl">
                  <input
                    type="color"
                    className="well"
                    value={step.accent}
                    onChange={e => setStep({ ...step, accent: e.target.value })}
                  />
                </div>
              </div>
              <p className="help">Clips are laid out from the song's sections with your library's photos and videos.</p>
              <div className="actions">
                <button className="tb" disabled={!!busy} onClick={() => setStep({ kind: 'list' })}>
                  Cancel
                </button>
                <button
                  className="tb prominent"
                  disabled={!!busy || !step.name.trim() || !step.songId}
                  onClick={() => void create(step.name.trim(), step.songId, step.accent)}
                >
                  Create
                </button>
              </div>
            </>
          ) : step.kind === 'remove' ? (
            <>
              <p className="help">
                Remove “{step.project.name}”? Its file moves to assets/projects/_removed, so nothing is lost.
              </p>
              <div className="actions">
                <button className="tb" disabled={!!busy} onClick={() => setStep({ kind: 'list' })}>
                  Cancel
                </button>
                <button className="tb prominent danger" disabled={!!busy} onClick={() => void remove(step.project)}>
                  Remove
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="list projects-list">
                {projects.map(p => (
                  <div
                    key={p.id}
                    className={'li' + (p.id === current.id ? ' on' : '')}
                    onClick={() => {
                      if (p.id !== current.id && !busy && step.kind === 'list') void open(p.id);
                    }}
                    title={p.id === current.id ? 'The open project' : 'Open this project'}
                  >
                    <i className="project-swatch" style={{ background: p.accent.hex }} />
                    {step.kind === 'rename' && step.id === p.id ? (
                      <input
                        className="num li-main"
                        style={textInput}
                        value={step.name}
                        autoFocus
                        onClick={e => e.stopPropagation()}
                        onChange={e => setStep({ ...step, name: e.target.value })}
                        onKeyDown={e => {
                          if (e.key === 'Enter' && step.name.trim()) void rename(p.id, step.name.trim());
                          if (e.key === 'Escape') setStep({ kind: 'list' });
                          e.stopPropagation();
                        }}
                      />
                    ) : (
                      <div className="li-main">
                        <div className="nm">{p.name}</div>
                        <div className="ds">{songName(p.songId)}</div>
                      </div>
                    )}
                    <div className="project-actions" onClick={e => e.stopPropagation()}>
                      <button
                        className="tb"
                        disabled={!!busy}
                        onClick={() => setStep({ kind: 'rename', id: p.id, name: p.name })}
                      >
                        Rename
                      </button>
                      <button className="tb" disabled={!!busy} onClick={() => void duplicate(p)}>
                        Duplicate
                      </button>
                      <button
                        className="tb"
                        disabled={!!busy || projects.length < 2}
                        onClick={() => setStep({ kind: 'remove', project: p })}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <div className="actions">
                <button className="tb" disabled={!!busy} onClick={onClose}>
                  Close
                </button>
                <button
                  className="tb prominent"
                  disabled={!!busy || !songs.length}
                  onClick={() =>
                    setStep({ kind: 'new', name: NEW_PROJECT_NAME, songId: songs[0].id, accent: DEFAULT_ACCENT })
                  }
                >
                  New project…
                </button>
              </div>
            </>
          )}
          {(busy || error) && <p className={'help' + (error ? ' err' : '')}>{error || busy}</p>}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
