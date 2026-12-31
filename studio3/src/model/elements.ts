import { COMBO_PHOTO, DEFAULT_ELEMENT_TEXT, EXPERTS_LOGO_MEDIA_ID, NEBULA_SUBJECT } from '../constants.ts';
import type { ClipElement, ElementKind, MediaItem } from './types.ts';

export const ELEMENTS: Record<ElementKind, string> = {
  text: 'Text',
  logo: 'Logo',
  logoPhoto: 'Logo over photo',
  empty: 'No particles',
};
export const ELEMENT_KINDS = ['text', 'logo', 'logoPhoto', 'empty'] as const satisfies readonly ElementKind[];

export function elementSubject(element: ClipElement): string {
  switch (element.kind) {
    case 'text':
      return JSON.stringify({ kind: element.kind, text: element.text, hot: element.hot });
    case 'logo':
      return JSON.stringify({ kind: element.kind, logo: element.logo });
    case 'logoPhoto':
      return JSON.stringify({ kind: element.kind, logo: element.logo, photo: element.photo });
    case 'empty':
      return JSON.stringify({ kind: element.kind });
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const asString = (value: unknown): string => (typeof value === 'string' ? value : '');

function readElement(value: unknown): ClipElement | null {
  if (!isRecord(value)) return null;
  if (value.kind === 'text') return { kind: 'text', text: asString(value.text), hot: asString(value.hot) };
  if (value.kind === 'empty') return { kind: 'empty' };
  if (value.kind === 'logo') return { kind: 'logo', logo: asString(value.logo) };
  if (value.kind === 'logoPhoto')
    return { kind: 'logoPhoto', logo: asString(value.logo), photo: asString(value.photo) };
  return null;
}

function parseElement(subject: string): ClipElement | null {
  try {
    return readElement(JSON.parse(subject));
  } catch {
    return null;
  }
}

const parsedSubjects = new Map<string, ClipElement | null>();

export function elementOf(subject: string): ClipElement | null {
  if (!subject.startsWith('{')) return null;
  const cached = parsedSubjects.get(subject);
  if (cached !== undefined) return cached;
  const element = parseElement(subject);
  parsedSubjects.set(subject, element);
  return element;
}

export const isElementSubject = (subject: string): boolean => elementOf(subject) !== null;

export const showsNoForm = (...subjects: string[]): boolean =>
  subjects.every(subject => elementOf(subject)?.kind === 'empty');

export const isShapeSubject = (subject: string): boolean => {
  const element = elementOf(subject);
  return subject === NEBULA_SUBJECT || (element !== null && element.kind !== 'logoPhoto');
};

export function mediaIdsOf(subject: string): string[] {
  if (subject === NEBULA_SUBJECT) return [];
  const element = elementOf(subject);
  if (!element) return [subject];
  if (element.kind === 'text' || element.kind === 'empty') return [];
  return (element.kind === 'logo' ? [element.logo] : [element.logo, element.photo]).filter(Boolean);
}

export const usesMedia = (subject: string, mediaIds: readonly string[]): boolean =>
  mediaIdsOf(subject).some(id => mediaIds.includes(id));

export const missingMedia = (subject: string, media: MediaItem[]): string | undefined =>
  mediaIdsOf(subject).find(id => !media.some(item => item.id === id));

export function subjectLabel(subject: string): string {
  if (subject === NEBULA_SUBJECT) return 'Particle nebula';
  const element = elementOf(subject);
  if (!element) return subject;
  if (element.kind === 'text') return `${ELEMENTS.text} · ${element.text.replace(/\s+/g, ' ').trim()}`;
  return ELEMENTS[element.kind];
}

export function clipLabel(subject: string, media: MediaItem[]): string {
  const missing = missingMedia(subject, media);
  if (missing) return `Missing · ${missing}`;
  return media.find(item => item.id === subject)?.label || subjectLabel(subject);
}

export type SubjectKind = MediaItem['type'] | 'element' | 'missing' | 'unreadable';
export interface SubjectView {
  kind: SubjectKind;
  label: string;
  item: MediaItem | undefined;
  problem: string;
}

export function subjectView(subject: string, media: MediaItem[], unreadable: Record<string, string>): SubjectView {
  const item = media.find(entry => entry.id === subject);
  const label = clipLabel(subject, media);
  if (missingMedia(subject, media) !== undefined)
    return { kind: 'missing', label, item, problem: 'This picture is not in the library any more' };
  const reason = unreadable[subject];
  if (reason) return { kind: 'unreadable', label: `Unreadable · ${label}`, item, problem: reason };
  return { kind: item?.type ?? 'element', label, item, problem: '' };
}

const photoIds = (media: MediaItem[]) => media.filter(item => item.type === 'photo').map(item => item.id);

export function defaultElement(kind: ElementKind, media: MediaItem[]): ClipElement {
  if (kind === 'empty') return { kind };
  if (kind === 'text') return { kind, text: DEFAULT_ELEMENT_TEXT, hot: '' };
  const logo = photoIds(media)[0] ?? '';
  if (kind === 'logo') return { kind, logo };
  return { kind, logo, photo: photoIds(media).find(id => id !== logo) ?? '' };
}

type FilmElement = 'title' | 'js' | 'eo' | 'logo' | 'combo';

const FILM_ELEMENTS: Record<FilmElement, ClipElement> = {
  title: { kind: 'text', text: 'WHERE YOUR\nHEART IS', hot: 'HEART' },
  js: { kind: 'text', text: 'JOHN\nSUMMIT', hot: '' },
  eo: { kind: 'text', text: 'EXPERTS\nONLY', hot: '' },
  logo: { kind: 'logo', logo: EXPERTS_LOGO_MEDIA_ID },
  combo: { kind: 'logoPhoto', logo: EXPERTS_LOGO_MEDIA_ID, photo: COMBO_PHOTO },
};

const FILM_SUBJECTS: Record<FilmElement, string> = {
  title: elementSubject(FILM_ELEMENTS.title),
  js: elementSubject(FILM_ELEMENTS.js),
  eo: elementSubject(FILM_ELEMENTS.eo),
  logo: elementSubject(FILM_ELEMENTS.logo),
  combo: elementSubject(FILM_ELEMENTS.combo),
};

export const LOGO_EMITTER_SUBJECT = FILM_SUBJECTS.logo;

const isFilmElement = (id: string): id is FilmElement => Object.hasOwn(FILM_SUBJECTS, id);

export function readSubject(raw: unknown, mediaIds: string[]): string {
  if (typeof raw !== 'string') return NEBULA_SUBJECT;
  if (raw === NEBULA_SUBJECT || mediaIds.includes(raw)) return raw;
  if (isFilmElement(raw)) return FILM_SUBJECTS[raw];
  const element = elementOf(raw);
  if (element) return elementSubject(element);
  return raw && !raw.startsWith('{') ? raw : NEBULA_SUBJECT;
}
