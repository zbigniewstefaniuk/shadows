import { shownClips, type ShownClip } from './layers.ts';
import { SECTIONS, sectionAt, type SectionKind } from './song.ts';
import type { Project } from './types.ts';

interface StoryboardSection {
  bar: number;
  label: string;
  kind: SectionKind;
  clips: ShownClip[];
}

const middleOf = ({ start, end }: ShownClip) => (start + end) / 2;

export function storyboardOf(lanes: Pick<Project, 'clips' | 'layers'>): StoryboardSection[] {
  const clips = shownClips(lanes);
  return SECTIONS.map(section => {
    const [bar, , label, kind] = section;
    return { bar, label, kind, clips: clips.filter(clip => sectionAt(middleOf(clip)) === section) };
  }).filter(section => section.clips.length > 0);
}
