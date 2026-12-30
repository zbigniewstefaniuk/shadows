import { IMPORT_EXTENSIONS, SERVER } from '../constants.ts';
import type { SongMap } from '../model/song.ts';
import type { MediaItem } from '../model/types.ts';
import { studio } from '../store.ts';
import { errMsg, serverJson } from '../util.ts';
import { notices, reportProblem } from './notices.ts';
import { fetchSongs } from './useBootProject.ts';

type ImportKind = keyof typeof IMPORT_EXTENSIONS;
interface MediaReply {
  media: MediaItem[];
  entry: MediaItem;
}

const IMPORT_KINDS = Object.keys(IMPORT_EXTENSIONS) as ImportKind[];
const USABLE_FILES = IMPORT_KINDS.map(kind => `${kind}s (${IMPORT_EXTENSIONS[kind].join(', ')})`).join(', ');

export const acceptOf = (...kinds: ImportKind[]) =>
  kinds.flatMap(kind => IMPORT_EXTENSIONS[kind].map(extension => `.${extension}`)).join(',');

function kindOf(file: File): ImportKind {
  const extension = file.name.split('.').at(-1)?.toLowerCase() ?? '';
  const kind = IMPORT_KINDS.find(name => IMPORT_EXTENSIONS[name].some(known => known === extension));
  if (!kind) throw new Error(`The studio can use ${USABLE_FILES}.`);
  return kind;
}

async function upload<T>(url: string, file: File): Promise<T> {
  const response = await fetch(`${url}?name=${encodeURIComponent(file.name)}`, { method: 'POST', body: file }).catch(
    () => {
      throw new Error('The studio server is not answering. Start it, then import the file again.');
    },
  );
  return serverJson<T>(response);
}

async function checkPhoto(file: File) {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('It is damaged, or it is not really a photo.');
  });
  bitmap.close();
}

async function checkVideo(file: File) {
  const video = document.createElement('video');
  const url = URL.createObjectURL(file);
  try {
    await new Promise<void>((resolve, reject) => {
      const refuse = () =>
        reject(new Error('It is damaged, has no picture, or uses a codec this browser cannot play. Try an H.264 MP4.'));
      video.addEventListener('loadeddata', () => (video.videoWidth > 0 ? resolve() : refuse()), { once: true });
      video.addEventListener('error', refuse, { once: true });
      video.muted = true;
      video.preload = 'auto';
      video.src = url;
    });
  } finally {
    video.removeAttribute('src');
    URL.revokeObjectURL(url);
  }
}

async function importMedia(file: File) {
  const { media, entry } = await upload<MediaReply>(SERVER.mediaUpload, file);
  studio().setMedia(media);
  studio().setView({ library: 'media' });
  studio().setStatus(`Imported ${entry.label}. Its AI depth is being made; until then it looks flat.`);
}

export async function uploadSong(file: File): Promise<SongMap> {
  const song = await upload<SongMap>(SERVER.songUpload, file);
  studio().setSongs(await fetchSongs());
  return song;
}

async function importSong(file: File) {
  const song = await uploadSong(file);
  const sections = song.sections.length;
  const notice = notices.add({
    type: 'done',
    title: `Imported ${song.name}`,
    description: `${song.bpm} BPM, ${sections} ${sections === 1 ? 'section' : 'sections'}. A song belongs to a project, so start one on it.`,
    timeout: 0,
    actionProps: {
      children: 'New project with this song',
      onClick: () => {
        notices.close(notice);
        studio().setScreen({ kind: 'newProject', songId: song.id });
      },
    },
  });
}

const IMPORTERS: Record<ImportKind, (file: File) => Promise<void>> = {
  photo: async file => {
    await checkPhoto(file);
    await importMedia(file);
  },
  video: async file => {
    await checkVideo(file);
    await importMedia(file);
  },
  song: importSong,
};

export async function importFiles(files: readonly File[]) {
  for (const file of files) {
    studio().setImporting({ state: 'working', fileName: file.name });
    try {
      await IMPORTERS[kindOf(file)](file);
    } catch (e) {
      reportProblem(`${file.name} was not imported`, errMsg(e));
    }
  }
  studio().setImporting({ state: 'idle' });
}
