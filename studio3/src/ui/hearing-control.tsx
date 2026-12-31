import { useStudio, type Hearing } from '../store.ts';
import { Segmented } from './controls/segmented.tsx';

const HEARING: Record<Hearing, string> = { song: 'Song', both: 'Both', clip: 'Clip' };

export function HearingControl() {
  const hearing = useStudio(s => s.view.hearing);
  const setView = useStudio(s => s.setView);
  return <Segmented small value={hearing} options={HEARING} onChange={next => setView({ hearing: next })} />;
}
