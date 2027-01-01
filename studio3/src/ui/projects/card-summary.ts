import { queryOptions, useQuery } from '@tanstack/react-query';
import { PROJECT_CARD_THUMBS } from '../../constants.ts';
import { elementOf } from '../../model/elements.ts';
import { allClips } from '../../model/layers.ts';
import { ratioLabel, sanitize } from '../../model/project.ts';
import { shownMediaOf } from '../../model/ray-scene.ts';
import type { Clip, MediaItem } from '../../model/types.ts';
import { stillOf, useMedia } from '../../server/media.ts';
import { fetchProject, type ProjectEntry } from '../../server/projects.ts';
import { scenePictureOf } from '../inspector/scene-pictures.ts';

interface CardSummary {
  facts: string[];
  thumbs: string[];
}

const NOTHING_YET: CardSummary = { facts: [], thumbs: [] };

const savedProjectQuery = ({ id, saved }: ProjectEntry) =>
  queryOptions({
    queryKey: ['saved-project', id, saved],
    queryFn: async () => (await fetchProject(id)).data,
    staleTime: Infinity,
  });

function mediaIdOf(subject: string): string {
  const element = elementOf(subject);
  if (!element) return subject;
  if (element.kind === 'logoPhoto') return element.photo;
  return element.kind === 'logo' ? element.logo : '';
}

function pictureOf({ subject, rayScene }: Clip, media: MediaItem[]): string | undefined {
  const ids = [mediaIdOf(subject), rayScene && shownMediaOf(rayScene)];
  const item = media.find(({ id }) => ids.includes(id));
  return item ? stillOf(item) : rayScene && scenePictureOf(rayScene.world);
}

function summarize(stored: unknown, media: MediaItem[]): CardSummary {
  const project = sanitize(stored, media);
  if (!project) return { facts: ['cannot be read'], thumbs: [] };
  const clips = allClips(project);
  const pictures = new Set(clips.flatMap(clip => pictureOf(clip, media) ?? []));
  return {
    facts: [`${clips.length} clips`, ratioLabel(project.format)],
    thumbs: [...pictures].slice(0, PROJECT_CARD_THUMBS),
  };
}

export function useCardSummary(project: ProjectEntry): CardSummary {
  const media = useMedia();
  const { data } = useQuery(savedProjectQuery(project));
  return data === undefined ? NOTHING_YET : summarize(data, media);
}
