import { queryOptions, useQuery } from '@tanstack/react-query';
import { PROJECT_CARD_THUMBS } from '../../constants.ts';
import { elementOf } from '../../model/elements.ts';
import { allClips } from '../../model/layers.ts';
import { ratioLabel, sanitize } from '../../model/project.ts';
import type { MediaItem } from '../../model/types.ts';
import { useMedia } from '../../server/media.ts';
import { fetchProject, type ProjectEntry } from '../../server/projects.ts';

interface CardSummary {
  facts: string[];
  thumbs: MediaItem[];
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

function summarize(stored: unknown, media: MediaItem[]): CardSummary {
  const mediaIds = media.map(item => item.id);
  const project = sanitize(stored, mediaIds);
  if (!project) return { facts: ['cannot be read'], thumbs: [] };
  const subjects = [...new Set(allClips(project).map(clip => mediaIdOf(clip.subject)))];
  const thumbs = subjects.flatMap(subject => media.find(item => item.id === subject) ?? []);
  return {
    facts: [`${allClips(project).length} clips`, ratioLabel(project.format)],
    thumbs: thumbs.slice(0, PROJECT_CARD_THUMBS),
  };
}

export function useCardSummary(project: ProjectEntry): CardSummary {
  const media = useMedia();
  const { data } = useQuery(savedProjectQuery(project));
  return data === undefined ? NOTHING_YET : summarize(data, media);
}
