import { FIRST_OPENED_AT_S, LAYOUT_STORAGE_KEY, PLACE_STORAGE_PREFIX, TIMELINE_HEIGHT } from '../constants.ts';
import { allClips } from '../model/layers.ts';
import { clamp, tBar } from '../model/song.ts';
import type { Project, Selection } from '../model/types.ts';
import type { LaneFold, View } from './types.ts';

export interface Place {
  t: number;
  view: Pick<View, 'pxPerBar' | 'loop'>;
  selection: Selection;
}
type Stored = Record<string, unknown>;

const FOLDS: readonly LaneFold[] = ['open', 'folded'];
const SHOWN: readonly boolean[] = [true, false];
const CHOICES = {
  inspector: ['selection', 'physics', 'look'],
  library: ['media', 'elements', 'emitters', 'song'],
  mediaKind: ['all', 'video', 'photo'],
  mediaOrder: ['used', 'newest', 'name'],
  filmView: ['timeline', 'storyboard'],
  snap: ['beat', 'bar', 'off'],
  snapGrid: ['beat', 'bar'],
  projectOrder: ['saved', 'name', 'song'],
  sceneSettings: ['all', 'changed'],
  graphLane: FOLDS,
  airLane: FOLDS,
  showLibrary: SHOWN,
  showInspector: SHOWN,
  hud: SHOWN,
  safe: SHOWN,
} as const satisfies { [Field in keyof View]?: readonly View[Field][] };

const isStored = (value: unknown): value is Stored =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function read(key: string): Stored {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '{}');
    return isStored(value) ? value : {};
  } catch {
    return {};
  }
}

export function rememberedLayout(): Partial<View> {
  const stored = read(LAYOUT_STORAGE_KEY);
  const chosen = Object.entries(CHOICES).filter(([field, choices]) =>
    choices.some((choice: unknown) => choice === stored[field]),
  );
  const sections = isStored(stored.sectionsOpen) ? Object.entries(stored.sectionsOpen) : [];
  return {
    ...Object.fromEntries(chosen.map(([field]) => [field, stored[field]])),
    ...(isNumber(stored.tlh) ? { tlh: clamp(stored.tlh, TIMELINE_HEIGHT.min, TIMELINE_HEIGHT.max) } : {}),
    sectionsOpen: Object.fromEntries(
      sections.filter((entry): entry is [string, boolean] => typeof entry[1] === 'boolean'),
    ),
  };
}

export function rememberLayout(view: View) {
  const { tlh, sectionsOpen } = view;
  const chosen = Object.keys(CHOICES).map(field => [field, view[field as keyof typeof CHOICES]]);
  localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify({ ...Object.fromEntries(chosen), tlh, sectionsOpen }));
}

function readSelection(stored: unknown, project: Project, t: number): Selection {
  const { kind, id } = isStored(stored) ? stored : {};
  const emitter = kind === 'emitter' && project.emitters.find(entry => entry.id === id);
  if (emitter) return { kind: 'emitter', id: emitter.id };
  const clipAtPlayhead = project.clips.findLast(({ start }) => start <= tBar(t)) ?? project.clips[0];
  const clip = allClips(project).find(entry => entry.id === id) ?? clipAtPlayhead;
  return { kind: 'clip', id: clip.id };
}

export function rememberedPlace(project: Project): Place {
  const { t: storedT, pxPerBar, loop, selection } = read(PLACE_STORAGE_PREFIX + project.meta.id);
  const t = isNumber(storedT) ? storedT : FIRST_OPENED_AT_S;
  return {
    t,
    view: {
      pxPerBar: isNumber(pxPerBar) ? pxPerBar : 0,
      loop: isStored(loop) && isNumber(loop.a) && isNumber(loop.b) ? { a: loop.a, b: loop.b } : null,
    },
    selection: readSelection(selection, project, t),
  };
}

export function rememberPlace(projectId: string, t: number, { pxPerBar, loop }: View, selection: Selection) {
  localStorage.setItem(PLACE_STORAGE_PREFIX + projectId, JSON.stringify({ t, pxPerBar, loop, selection }));
}
