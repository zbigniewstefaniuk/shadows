import { useEffect, useRef, useState } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { useProject, useStudio, studio } from '../store.ts';
import { fetchSongs, songLength } from '../app/useBootProject.ts';
import { importProjectFile } from '../app/importSaves.ts';
import { elementOf } from '../model/elements.ts';
import { PROJECT_TEMPLATES, accentOf, sanitize, templateProject, type ProjectTemplate } from '../model/project.ts';
import { songSections, songSeconds, type SongMap } from '../model/song.ts';
import type { MediaItem } from '../model/types.ts';
import {
  createProject,
  duplicateProject,
  fetchProject,
  fetchProjects,
  flushSave,
  openProject,
  removeProject,
  renameProject,
  type ProjectEntry,
} from '../store/persistence.ts';
import { Popup } from './controls/Popup.tsx';
import { Icon, icons } from './controls/icons.tsx';
import { APP_NAME, DEFAULT_ACCENT, NEW_PROJECT_NAME, PROJECT_CARD_THUMBS } from '../constants.ts';
import { errMsg } from '../util.ts';

type Step =
  | { kind: 'list' }
  | { kind: 'rename'; id: string; name: string }
  | { kind: 'remove'; id: string }
  | { kind: 'new'; name: string; songId: string; accent: string; template: ProjectTemplate };

interface CardSummary {
  clipCount: number;
  thumbs: MediaItem[];
}

const TEMPLATE_IDS = Object.keys(PROJECT_TEMPLATES) as ProjectTemplate[];
const SAVED_FORMAT = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

const minutes = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${Math.floor(seconds % 60)
    .toString()
    .padStart(2, '0')}`;

function mediaIdOf(subject: string): string {
  const element = elementOf(subject);
  if (!element) return subject;
  if (element.kind === 'logoPhoto') return element.photo;
  return element.kind === 'logo' ? element.logo : '';
}

async function summarize(id: string, media: MediaItem[]): Promise<CardSummary> {
  const project = sanitize(
    await fetchProject(id),
    media.map(item => item.id),
  );
  const subjects = [...new Set((project?.clips ?? []).map(clip => mediaIdOf(clip.subject)))];
  const thumbs = subjects.flatMap(subject => media.find(item => item.id === subject) ?? []);
  return { clipCount: project?.clips.length ?? 0, thumbs: thumbs.slice(0, PROJECT_CARD_THUMBS) };
}

async function summarizeAll(list: ProjectEntry[], media: MediaItem[]): Promise<Record<string, CardSummary>> {
  const cards = await Promise.all(list.map(entry => summarize(entry.id, media)));
  return Object.fromEntries(list.map((entry, index) => [entry.id, cards[index]]));
}

function Thumb({ item }: { item: MediaItem }) {
  return item.type === 'photo' ? (
    <img src={'/' + item.src} alt="" loading="lazy" />
  ) : (
    <video src={'/' + item.src + '#t=1'} muted preload="metadata" />
  );
}

export function ProjectsHome({ onClose }: { onClose: () => void }) {
  const current = useProject(p => p.meta);
  const media = useStudio(s => s.media);
  const [projects, setProjects] = useState<ProjectEntry[]>([]);
  const [summaries, setSummaries] = useState<Record<string, CardSummary>>({});
  const [songs, setSongs] = useState<SongMap[]>([]);
  const [step, setStep] = useState<Step>({ kind: 'list' });
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  const showProjects = async (list: ProjectEntry[]) => {
    setProjects(list);
    setSummaries(await summarizeAll(list, media));
  };
  useEffect(() => {
    let cancelled = false;
    Promise.all([flushSave().then(fetchProjects), fetchSongs()]).then(
      ([list, library]) => {
        if (cancelled) return;
        setSongs(library);
        setProjects(list.projects);
        void summarizeAll(list.projects, media).then(cards => {
          if (!cancelled) setSummaries(cards);
        });
      },
      e => setError(errMsg(e)),
    );
    return () => {
      cancelled = true;
    };
  }, [media]);
  const songOf = (id: string) => songs.find(song => song.id === id);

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
  const open = (id: string) => (id === current.id ? onClose() : void run('Opening…', () => openProject(id)));
  const duplicate = (project: ProjectEntry) =>
    run(`Duplicating ${project.name}…`, async () => {
      await flushSave();
      await duplicateProject(project.id);
      await showProjects((await fetchProjects()).projects);
    });
  const rename = (id: string, name: string) =>
    run('Renaming…', async () => {
      if (id === current.id) {
        studio().edit(p => {
          p.meta.name = name;
        });
        await flushSave();
        await showProjects((await fetchProjects()).projects);
      } else await showProjects((await renameProject(id, name)).projects);
      setStep({ kind: 'list' });
    });
  const remove = (project: ProjectEntry) =>
    run(`Removing ${project.name}…`, async () => {
      const { projects: left } = await removeProject(project.id);
      if (project.id === current.id) return openProject(left[0].id);
      await showProjects(left);
      setStep({ kind: 'list' });
    });
  const create = (name: string, songId: string, accent: string, template: ProjectTemplate) =>
    run(`Making ${name}…`, async () => {
      const song = songOf(songId);
      if (!song) throw new Error('pick a song');
      const seconds = songSeconds(song, (await songLength(song.audio)) ?? undefined);
      const meta = { id: '', name, songId, accent: accentOf(accent) };
      await openProject(await createProject(templateProject(meta, songSections(song, seconds), media, template), []));
    });
  const importFile = (file: File) =>
    run(`Importing ${file.name}…`, async () =>
      openProject(
        await importProjectFile(
          file,
          media.map(item => item.id),
        ),
      ),
    );
  const templateUsable = (template: ProjectTemplate) => {
    const kind = PROJECT_TEMPLATES[template].media;
    return kind === null || media.some(item => item.type === kind);
  };

  return (
    <Dialog.Root
      open
      onOpenChange={isOpen => {
        if (!isOpen && !busy) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Popup className="home">
          <header className="home-bar">
            <button className="tb" disabled={!!busy} onClick={onClose} title="Back to the open project (Esc)">
              <Icon d={icons.chev} style={{ transform: 'rotate(90deg)' }} /> {current.name}
            </button>
            <Dialog.Title className="home-title">
              <i className="brand-mark" /> {APP_NAME} · Projects
            </Dialog.Title>
            <div className="home-bar-actions">
              <button className="tb" disabled={!!busy} onClick={() => fileInput.current?.click()}>
                Import project file…
              </button>
              <button
                className="tb prominent"
                disabled={!!busy || !songs.length}
                onClick={() =>
                  setStep({
                    kind: 'new',
                    name: NEW_PROJECT_NAME,
                    songId: current.songId || songs[0].id,
                    accent: DEFAULT_ACCENT,
                    template: TEMPLATE_IDS.find(templateUsable) ?? 'empty',
                  })
                }
              >
                <Icon d={icons.plus} /> New project
              </button>
              <input
                ref={fileInput}
                type="file"
                accept=".json"
                hidden
                onChange={e => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void importFile(file);
                }}
              />
            </div>
          </header>
          <div className="home-body">
            {(busy || error) && <p className={'home-status' + (error ? ' err' : '')}>{error || busy}</p>}
            {step.kind === 'new' ? (
              <section className="home-new">
                <h2 className="home-heading">New project</h2>
                <div className="home-templates">
                  {TEMPLATE_IDS.map(template => (
                    <button
                      key={template}
                      className={'home-template' + (step.template === template ? ' on' : '')}
                      disabled={!templateUsable(template)}
                      onClick={() => setStep({ ...step, template })}
                    >
                      <b>{PROJECT_TEMPLATES[template].label}</b>
                      <span>{PROJECT_TEMPLATES[template].description}</span>
                    </button>
                  ))}
                </div>
                <label className="home-field">
                  <span>Name</span>
                  <input
                    className="num home-text"
                    value={step.name}
                    autoFocus
                    onChange={e => setStep({ ...step, name: e.target.value })}
                  />
                </label>
                <div className="home-field">
                  <span>Song</span>
                  <Popup
                    value={step.songId}
                    options={Object.fromEntries(songs.map(song => [song.id, song.name]))}
                    onChange={songId => setStep({ ...step, songId })}
                  />
                </div>
                <label className="home-field">
                  <span>Accent</span>
                  <input
                    type="color"
                    className="well"
                    value={step.accent}
                    onChange={e => setStep({ ...step, accent: e.target.value })}
                  />
                </label>
                <div className="home-new-actions">
                  <button className="tb" disabled={!!busy} onClick={() => setStep({ kind: 'list' })}>
                    Cancel
                  </button>
                  <button
                    className="tb prominent"
                    disabled={!!busy || !step.name.trim() || !step.songId}
                    onClick={() => void create(step.name.trim(), step.songId, step.accent, step.template)}
                  >
                    Create
                  </button>
                </div>
              </section>
            ) : (
              <div className="home-grid">
                {projects.map(project => {
                  const song = songOf(project.songId);
                  const summary = summaries[project.id];
                  const facts = [
                    song?.name ?? 'no song',
                    song ? minutes(song.duration) : '',
                    summary ? `${summary.clipCount} clips` : '',
                  ];
                  return (
                    <article
                      key={project.id}
                      className={'home-card' + (project.id === current.id ? ' on' : '')}
                      style={{ '--card-accent': project.accent.hex }}
                    >
                      <button
                        className="home-thumbs"
                        disabled={!!busy}
                        title={project.id === current.id ? 'Back to this project' : 'Open this project'}
                        onClick={() => open(project.id)}
                      >
                        {summary?.thumbs.map(item => (
                          <Thumb key={item.id} item={item} />
                        ))}
                        {project.id === current.id && <span className="home-badge">Open</span>}
                      </button>
                      <div className="home-card-body">
                        {step.kind === 'rename' && step.id === project.id ? (
                          <input
                            className="num home-text"
                            value={step.name}
                            autoFocus
                            onChange={e => setStep({ ...step, name: e.target.value })}
                            onKeyDown={e => {
                              if (e.key === 'Enter' && step.name.trim()) void rename(project.id, step.name.trim());
                              if (e.key === 'Escape') setStep({ kind: 'list' });
                              e.stopPropagation();
                            }}
                          />
                        ) : (
                          <div className="home-name">{project.name}</div>
                        )}
                        <div className="home-facts">{facts.filter(Boolean).join(' · ')}</div>
                        {project.saved !== undefined && (
                          <div className="home-saved">Saved {SAVED_FORMAT.format(project.saved * 1000)}</div>
                        )}
                      </div>
                      {step.kind === 'remove' && step.id === project.id ? (
                        <div className="home-confirm">
                          <span>Remove? Its file moves to assets/projects/_removed, so nothing is lost.</span>
                          <button className="tb" disabled={!!busy} onClick={() => setStep({ kind: 'list' })}>
                            Cancel
                          </button>
                          <button
                            className="tb prominent danger"
                            disabled={!!busy}
                            onClick={() => void remove(project)}
                          >
                            Remove
                          </button>
                        </div>
                      ) : (
                        <div className="home-card-actions">
                          <button
                            className="tb"
                            disabled={!!busy}
                            onClick={() => setStep({ kind: 'rename', id: project.id, name: project.name })}
                          >
                            Rename
                          </button>
                          <button className="tb" disabled={!!busy} onClick={() => void duplicate(project)}>
                            Duplicate
                          </button>
                          <button
                            className="tb"
                            disabled={!!busy || projects.length < 2}
                            onClick={() => setStep({ kind: 'remove', id: project.id })}
                          >
                            Remove
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
