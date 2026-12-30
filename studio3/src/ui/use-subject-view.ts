import { subjectView } from '../model/elements.ts';
import { useMedia } from '../server/media.ts';
import { useStudio } from '../store.ts';

export function useSubjectView(subject: string) {
  const media = useMedia();
  const unreadable = useStudio(s => s.unreadable);
  return subjectView(subject, media, unreadable);
}
