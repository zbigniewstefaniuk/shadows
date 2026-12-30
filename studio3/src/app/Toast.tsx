import { useEffect } from 'react';
import { STATUS_CLEAR_MS } from '../constants.ts';
import { studio, useStudio } from '../store.ts';

export default function Toast() {
  const status = useStudio(s => s.status);
  const error = useStudio(s => s.error);
  const save = useStudio(s => s.save);
  useEffect(() => {
    if (!status) return;
    const id = setTimeout(() => studio().setStatus(''), STATUS_CLEAR_MS);
    return () => clearTimeout(id);
  }, [status]);
  const unsaved = save.state === 'failed' ? `Not saved to the studio server (${save.reason}). Trying again…` : '';
  const message = error || status || unsaved;
  if (!message) return null;
  return <div className={'toast' + (message === status ? '' : ' err')}>{message}</div>;
}
