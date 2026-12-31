import { useStudio, type FilmView } from '../store.ts';
import { Segmented } from './controls/segmented.tsx';

const FILM_VIEWS: Record<FilmView, string> = { timeline: 'Timeline', storyboard: 'Storyboard' };

export function FilmViewSwitch() {
  const filmView = useStudio(s => s.view.filmView);
  const setView = useStudio(s => s.setView);
  return <Segmented small value={filmView} options={FILM_VIEWS} onChange={next => setView({ filmView: next })} />;
}
