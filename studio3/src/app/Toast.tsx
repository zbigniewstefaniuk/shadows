import { useStudio } from '../store.ts';

export default function Toast() {
  const status = useStudio(s => s.status);
  const error = useStudio(s => s.error);
  if (!status && !error) return null;
  return <div className={'toast' + (error ? ' err' : '')}>{error || status}</div>;
}
