import { studio } from '../store.ts';

export const showSongs = () => studio().setView({ library: 'song', showLibrary: true, cinema: false });
