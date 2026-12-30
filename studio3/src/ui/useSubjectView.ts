import { subjectView } from '../model/elements.ts';
import { useStudio } from '../store.ts';

export function useSubjectView(subject: string) {
  const media = useStudio(s => s.media);
  const unreadable = useStudio(s => s.unreadable);
  return subjectView(subject, media, unreadable);
}
