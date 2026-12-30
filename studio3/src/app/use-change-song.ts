import { useMutation } from '@tanstack/react-query';
import type { SongMap } from '../model/song.ts';
import type { SongFit } from '../model/song-fit.ts';
import { notices } from './notices.ts';

const FIT_NOTES: Record<SongFit, string> = {
  kept: 'The clips stay on the same bars.',
  squeezed: 'It is shorter, so the clips were squeezed to fit. The edit as it was is in Versions.',
};
const openProjectCode = () => import('./open-project.ts');

export const useChangeSong = () =>
  useMutation({
    mutationFn: async (song: SongMap) => (await openProjectCode()).changeSong(song),
    onSuccess: (fit, { name }) =>
      notices.add({ type: 'done', title: `This project now plays ${name}`, description: FIT_NOTES[fit] }),
    meta: { doing: 'Changing the song…', failed: 'The song was not changed' },
  });
