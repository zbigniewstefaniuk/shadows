/* The toast in the corner: the current error, else the current status line. */
import { useStudio } from '../store.ts';

export default function Toast() {
  const status = useStudio(s => s.status),
    error = useStudio(s => s.error);
  if (!status && !error) return null;
  return <div className={'toast' + (error ? ' err' : '')}>{error || status}</div>;
}
