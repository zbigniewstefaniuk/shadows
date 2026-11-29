/* The status line clears itself a few seconds after it last changed. */
import { useEffect } from 'react';
import { useStudio, studio } from '../store.ts';

const STATUS_MS = 5000;

export function useStatusAutoClear() {
  const status = useStudio(s => s.status);
  useEffect(() => {
    if (!status) return;
    const id = setTimeout(() => studio().setStatus(''), STATUS_MS);
    return () => clearTimeout(id);
  }, [status]);
}
