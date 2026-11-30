import { useEffect } from 'react';
import { useStudio, studio } from '../store.ts';
import { STATUS_CLEAR_MS } from '../constants.ts';

export function useStatusAutoClear() {
  const status = useStudio(s => s.status);
  useEffect(() => {
    if (!status) return;
    const id = setTimeout(() => studio().setStatus(''), STATUS_CLEAR_MS);
    return () => clearTimeout(id);
  }, [status]);
}
