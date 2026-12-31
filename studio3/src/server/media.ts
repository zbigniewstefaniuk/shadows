import { queryOptions, useSuspenseQuery } from '@tanstack/react-query';
import { DEPTH_JOB_POLL_MS, SERVER } from '../constants.ts';
import type { MediaFault } from '../model/media-faults.ts';
import type { Jobs, MediaItem } from '../model/types.ts';
import { queryClient } from './client.ts';
import { request, withJson } from './request.ts';

interface MediaReply {
  media: MediaItem[];
}
interface MediaUpload extends MediaReply {
  entry: MediaItem;
}

const itemUrl = (id: string) => `${SERVER.media}/${id}`;
const unfinished = (jobs: Jobs | undefined) =>
  Object.values(jobs ?? {}).some(state => state === 'queued' || state === 'running');

export const mediaQuery = queryOptions({
  queryKey: ['media'],
  queryFn: () => request<MediaItem[]>(SERVER.media),
});
export const jobsQuery = queryOptions({
  queryKey: ['jobs'],
  queryFn: () => request<Jobs>(SERVER.jobs),
  refetchInterval: query => unfinished(query.state.data) && DEPTH_JOB_POLL_MS,
});

export const faultsQuery = queryOptions({
  queryKey: ['media-faults'],
  queryFn: () => request<MediaFault[]>(SERVER.mediaFaults),
});

export const stillOf = ({ id, src }: MediaItem) => `${SERVER.mediaFiles}/${id}_still.jpg?${encodeURIComponent(src)}`;
export const useMedia = () => useSuspenseQuery(mediaQuery).data;
export const mediaNow = () => queryClient.getQueryData(mediaQuery.queryKey) ?? [];
export const followJobs = () => queryClient.invalidateQueries({ queryKey: jobsQuery.queryKey });

async function changeMedia<Reply extends MediaReply>(change: Promise<Reply>): Promise<Reply> {
  const reply = await change;
  queryClient.setQueryData(mediaQuery.queryKey, reply.media);
  void queryClient.invalidateQueries({ queryKey: faultsQuery.queryKey });
  return reply;
}

export const renameMedia = (id: string, label: string) =>
  changeMedia(request<MediaReply>(itemUrl(id), withJson('PATCH', { label })));

export const keepAsItIs = (id: string, what: 'name' | 'frame' | `twin:${string}`) =>
  changeMedia(request<MediaReply>(itemUrl(id), withJson('PATCH', { fine: what })));

export const mergeMedia = ({ drop, keep }: { drop: string; keep: string }) =>
  changeMedia(request<MediaReply>(`${itemUrl(drop)}/merge`, withJson('POST', { into: keep })));

export async function cropFrame(id: string) {
  await changeMedia(request<MediaReply>(`${itemUrl(id)}/crop`, { method: 'POST' }));
  await followJobs();
}

export async function removeMedia(ids: readonly string[]) {
  for (const id of ids) await changeMedia(request<MediaReply>(itemUrl(id), { method: 'DELETE' }));
}

export async function remakeDepth(id: string) {
  await request<unknown>(`${itemUrl(id)}/depth`, { method: 'POST' });
  await followJobs();
}

export async function uploadMedia(file: File): Promise<MediaItem> {
  const url = `${SERVER.mediaUpload}?name=${encodeURIComponent(file.name)}`;
  const { entry } = await changeMedia(request<MediaUpload>(url, { method: 'POST', body: file }));
  await followJobs();
  return entry;
}
