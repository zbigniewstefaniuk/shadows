import { IMPORT_EXTENSIONS } from '../constants.ts';
import { uploadMedia } from '../server/media.ts';
import { uploadSong } from '../server/songs.ts';
import { studio } from '../store.ts';
import { errMsg } from '../util.ts';
import { notices, reportProblem } from './notices.ts';

type ImportKind = keyof typeof IMPORT_EXTENSIONS;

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
  const entry = await uploadMedia(file);
  studio().setView({ library: 'media' });
  studio().setStatus(`Imported ${entry.label}. Its AI depth is being made; until then it looks flat.`);
}

async function importSong(file: File) {
  const song = await uploadSong(file);
  const sections = song.sections.length;
  notices.add({
    type: 'done',
    title: `Imported ${song.name}`,
    description: `${song.bpm} BPM, ${sections} ${sections === 1 ? 'section' : 'sections'}. A song belongs to a project, so start one on it.`,
    timeout: 0,
    data: { songId: song.id },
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
