import { Toast } from '@base-ui/react/toast';
import type { SongMap } from '../model/song.ts';

export type NoticeData = { kind: 'song-imported'; song: SongMap } | { kind: 'song-silent' } | { kind: 'media-untidy' };

export const notices = Toast.createToastManager<NoticeData>();

export const reportProblem = (title: string, description: string, data?: NoticeData) =>
  notices.add({ id: title, type: 'problem', title, description, timeout: 0, priority: 'high', data });
