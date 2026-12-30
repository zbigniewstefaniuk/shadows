import { useIsMutating, useMutation } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { acceptOf } from '../../app/import-files.ts';
import { DEFAULT_ACCENT, FORMAT_PRESETS, UNNAMED_PROJECT } from '../../constants.ts';
import {
  PROJECT_TEMPLATES,
  accentOf,
  formatPreset,
  templateProject,
  type ProjectTemplate,
} from '../../model/project.ts';
import { freeName } from '../../model/project-list.ts';
import { shortTime, songSections, songSeconds, type SongMap } from '../../model/song.ts';
import { useMedia } from '../../server/media.ts';
import { createProject, refreshProjectList, useProjects } from '../../server/projects.ts';
import { playedSong, uploadSong, useSongs } from '../../server/songs.ts';
import { useStudio } from '../../store.ts';
import { FileButton } from '../controls/file-button.tsx';
import { Popup } from '../controls/popup.tsx';
import { PicturePicker } from './picture-picker.tsx';
import { Subpage } from './subpage.tsx';

interface Draft {
  name: string | null;
  songId: string;
  accent: string;
  template: ProjectTemplate;
  format: string;
  chosen: string[];
}

const TEMPLATE_IDS = Object.keys(PROJECT_TEMPLATES) as ProjectTemplate[];
const FORMAT_OPTIONS = Object.fromEntries(
  Object.entries(FORMAT_PRESETS).map(([key, preset]) => [key, `${preset.label} · ${preset.ratio}`]),
);

export function NewProjectPage({ asked }: { asked: string | undefined }) {
  const { projects } = useProjects();
  const media = useMedia();
  const songs = useSongs();
  const open = useStudio(s => s.project);
  const navigate = useNavigate();
  const busy = useIsMutating() > 0;
  const picturesFor = (template: ProjectTemplate) =>
    media.filter(item => item.type === PROJECT_TEMPLATES[template].media);
  const usable = (template: ProjectTemplate) =>
    PROJECT_TEMPLATES[template].media === null || picturesFor(template).length > 0;
  const [draft, setDraft] = useState<Draft>({
    name: null,
    songId: [asked, open?.meta.songId].find(id => songs.some(entry => entry.id === id)) ?? songs[0]?.id ?? '',
    accent: DEFAULT_ACCENT,
    template: TEMPLATE_IDS.find(usable) ?? 'empty',
    format: (open && formatPreset(open.format)) ?? 'phone',
    chosen: media.map(item => item.id),
  });
  const change = (patch: Partial<Draft>) => setDraft(before => ({ ...before, ...patch }));

  const song = songs.find(entry => entry.id === draft.songId);
  const taken = new Set(projects.map(project => project.name));
  const name = draft.name ?? freeName([song?.name ?? UNNAMED_PROJECT], taken);
  const pictures = picturesFor(draft.template);
  const subjects = pictures.map(item => item.id).filter(id => draft.chosen.includes(id));
  const ready = song && name.trim() && (pictures.length === 0 || subjects.length > 0);

  const addSong = useMutation({
    mutationFn: uploadSong,
    onSuccess: added => change({ songId: added.id }),
    meta: { doing: 'Importing the song and finding its tempo and sections…', failed: 'The song was not imported' },
  });
  const create = useMutation({
    mutationFn: async (chosenSong: SongMap) => {
      const seconds = songSeconds(chosenSong, (await playedSong(chosenSong.id))?.seconds);
      const { w, h } = FORMAT_PRESETS[draft.format];
      const project = templateProject({
        meta: { id: '', name: name.trim(), songId: chosenSong.id, accent: accentOf(draft.accent) },
        sections: songSections(chosenSong, seconds),
        media,
        subjects,
        template: draft.template,
        format: { w, h },
      });
      return createProject(project, []);
    },
    onSuccess: async projectId => {
      await refreshProjectList();
      await navigate({ to: '/projects/$projectId', params: { projectId } });
    },
    meta: { doing: 'Making the project…', failed: 'The project was not made' },
  });

  return (
    <Subpage title="New project">
      <form
        onSubmit={e => {
          e.preventDefault();
          if (song) create.mutate(song);
        }}
      >
        <Field label="Song">
          <Popup
            value={draft.songId}
            options={Object.fromEntries(songs.map(entry => [entry.id, entry.name]))}
            onChange={next => change({ songId: next })}
          />
          <FileButton accept={acceptOf('song')} disabled={busy} onPick={file => addSong.mutate(file)}>
            Import song…
          </FileButton>
          {song && (
            <span className="home-hint">
              {shortTime(song.duration)} · {song.bpm} BPM · {song.sections.length} sections
            </span>
          )}
        </Field>
        <Field label="Name">
          <input
            className="num home-text"
            aria-label="Name"
            value={name}
            autoFocus
            onChange={e => change({ name: e.target.value })}
          />
        </Field>
        <Field label="Format">
          <Popup value={draft.format} options={FORMAT_OPTIONS} onChange={format => change({ format })} />
        </Field>
        <Field label="Accent">
          <input
            type="color"
            className="well"
            aria-label="Accent"
            value={draft.accent}
            onChange={e => change({ accent: e.target.value })}
          />
        </Field>
        <div className="home-templates">
          {TEMPLATE_IDS.map(template => (
            <button
              key={template}
              type="button"
              className={'home-template' + (draft.template === template ? ' on' : '')}
              disabled={!usable(template)}
              onClick={() => change({ template })}
            >
              <b>{PROJECT_TEMPLATES[template].label}</b>
              <span>{PROJECT_TEMPLATES[template].description}</span>
            </button>
          ))}
        </div>
        {pictures.length > 0 && (
          <PicturePicker
            pictures={pictures}
            chosen={subjects}
            onChange={next =>
              change({ chosen: [...draft.chosen.filter(id => !pictures.some(item => item.id === id)), ...next] })
            }
          />
        )}
        <div className="home-new-actions">
          <Link to="/projects" className="tb">
            Cancel
          </Link>
          <button type="submit" className="tb prominent" disabled={busy || !ready}>
            Create
          </button>
        </div>
      </form>
    </Subpage>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="home-field">
      <span>{label}</span>
      <div className="home-control">{children}</div>
    </div>
  );
}
