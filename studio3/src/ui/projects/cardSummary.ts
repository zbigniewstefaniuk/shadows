import { useEffect, useState } from 'react';
import { PROJECT_CARD_THUMBS } from '../../constants.ts';
import { elementOf } from '../../model/elements.ts';
import { ratioLabel, sanitize } from '../../model/project.ts';
import type { MediaItem } from '../../model/types.ts';
import { useStudio } from '../../store.ts';
import { fetchProject } from '../../store/projectServer.ts';

interface CardSummary {
  facts: string[];
  thumbs: MediaItem[];
}

const NOTHING_YET: CardSummary = { facts: [], thumbs: [] };

function mediaIdOf(subject: string): string {
  const element = elementOf(subject);
  if (!element) return subject;
  if (element.kind === 'logoPhoto') return element.photo;
  return element.kind === 'logo' ? element.logo : '';
}

async function summarize(id: string, media: MediaItem[]): Promise<CardSummary> {
  const { data } = await fetchProject(id);
  const project = sanitize(
    data,
    media.map(item => item.id),
  );
  if (!project) return { facts: ['cannot be read'], thumbs: [] };
  const subjects = [...new Set(project.clips.map(clip => mediaIdOf(clip.subject)))];
  const thumbs = subjects.flatMap(subject => media.find(item => item.id === subject) ?? []);
  return {
    facts: [`${project.clips.length} clips`, ratioLabel(project.format)],
    thumbs: thumbs.slice(0, PROJECT_CARD_THUMBS),
  };
}

export function useCardSummary(id: string): CardSummary {
  const media = useStudio(s => s.media);
  const [summary, setSummary] = useState(NOTHING_YET);
  useEffect(() => {
    let cancelled = false;
    summarize(id, media).then(
      loaded => {
        if (!cancelled) setSummary(loaded);
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [id, media]);
  return summary;
}
