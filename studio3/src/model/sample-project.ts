import { APP_NAME, DEFAULT_ACCENT, NEBULA_SUBJECT, NO_SONG_ID, SAMPLE_PROJECT_NAME } from '../constants.ts';
import { elementSubject } from './elements.ts';
import { accentOf, projectFromRows, row, sceneDefaults, type Row } from './project.ts';
import type { Section } from './song.ts';
import type { Project } from './types.ts';

interface SampleSlide {
  readonly section: Section;
  readonly row: Row;
}

const slideText = (text: string, hot: string) => elementSubject({ kind: 'text', text, hot });

const SLIDES: readonly SampleSlide[] = [
  { section: [0, 5, 'Intro', 'intro'], row: row(NEBULA_SUBJECT, 'none', 'drift', 'mono', 'still') },
  {
    section: [5, 11, 'Section', 'section'],
    row: row(slideText(APP_NAME.toUpperCase().replace(' ', '\n'), ''), 'gather', 'push', 'cool', 'cruise'),
  },
  {
    section: [11, 16, 'Section', 'section'],
    row: row(slideText('ADD YOUR\nPHOTOS', 'PHOTOS'), 'stream', 'orbit-right', 'mono', 'accel'),
  },
  {
    section: [16, 22, 'Drop', 'drop'],
    row: row(slideText('DROP IN\nA SONG', 'SONG'), 'supernova', 'swing-out', 'vibrance', 'overdrive'),
  },
  {
    section: [22, 27, 'Breakdown', 'breakdown'],
    row: row(slideText('MAKE IT\nYOURS', 'YOURS'), 'dissolve', 'float', 'warm', 'brake'),
  },
  { section: [27, 32, 'Outro', 'outro'], row: row(NEBULA_SUBJECT, 'gather', 'pull-out', 'vibrance', 'still') },
];

export const sampleProject = (): Project =>
  projectFromRows(
    { id: '', name: SAMPLE_PROJECT_NAME, songId: NO_SONG_ID, accent: accentOf(DEFAULT_ACCENT) },
    SLIDES.map(slide => slide.row),
    sceneDefaults(DEFAULT_ACCENT),
    SLIDES.map(slide => slide.section),
  );
