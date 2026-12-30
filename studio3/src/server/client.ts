import { MutationCache, QueryClient } from '@tanstack/react-query';
import { reportProblem } from '../app/notices.ts';
import { SERVER_DATA_FRESH_MS } from '../constants.ts';
import { errMsg } from '../util.ts';

interface WorkNotes extends Record<string, unknown> {
  doing: string;
  failed: string;
}

declare module '@tanstack/react-query' {
  interface Register {
    mutationMeta: WorkNotes;
  }
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { networkMode: 'always', retry: false, staleTime: SERVER_DATA_FRESH_MS },
    mutations: { networkMode: 'always' },
  },
  mutationCache: new MutationCache({
    onError: (error, _variables, _result, { meta }) =>
      reportProblem(meta?.failed ?? 'That did not work', errMsg(error)),
  }),
});
