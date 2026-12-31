import { IMPORT_EXTENSIONS } from '../constants.ts';
import { mediaIdsOfFault, type MediaFault } from '../model/media-faults.ts';
import type { MediaItem } from '../model/types.ts';
import { queryClient } from '../server/client.ts';
import { faultsQuery, mediaNow, uploadMedia } from '../server/media.ts';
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
  return entry;
}

async function importSong(file: File) {
  const song = await uploadSong(file);
  const sections = song.sections.length;
  notices.add({
    type: 'done',
    title: `Imported ${song.name}`,
    description: `${song.bpm} BPM, ${sections} ${sections === 1 ? 'section' : 'sections'}.`,
    timeout: 0,
    data: { kind: 'song-imported', song },
  });
  return null;
}

const IMPORTERS: Record<ImportKind, (file: File) => Promise<MediaItem | null>> = {
  photo: async file => {
    await checkPhoto(file);
    return importMedia(file);
  },
  video: async file => {
    await checkVideo(file);
    return importMedia(file);
  },
  song: importSong,
};

function describeFault(fault: MediaFault): { title: string; description: string } {
  const labelOf = (id: string) => `“${mediaNow().find(item => item.id === id)?.label ?? id}”`;
  switch (fault.kind) {
    case 'twin':
      return {
        title: 'The same picture is in the library twice',
        description: `${labelOf(fault.drop.id)} and ${labelOf(fault.keep.id)} show the same.`,
      };
    case 'frame':
      return {
        title: `${labelOf(fault.id)} has a white frame`,
        description: 'The frame would show in the film as a white border.',
      };
    case 'unreadable':
      return { title: `${labelOf(fault.id)} can’t be read`, description: 'The studio cannot open the file.' };
  }
}

async function checkImported(items: readonly MediaItem[]) {
  const faults = await queryClient.fetchQuery({ ...faultsQuery, staleTime: 0 });
  const found = faults.filter(fault => items.some(({ id }) => mediaIdsOfFault(fault).includes(id)));
  if (!found.length) return;
  const told =
    found.length === 1
      ? describeFault(found[0])
      : {
          title: `${found.length} of the imported files need tidying up`,
          description: 'They are in the library twice or have a white frame.',
        };
  notices.add({ ...told, timeout: 0, data: { kind: 'media-untidy' } });
}

export async function importFiles(files: readonly File[]) {
  const imported: MediaItem[] = [];
  for (const file of files) {
    studio().setImporting({ state: 'working', fileName: file.name });
    try {
      const item = await IMPORTERS[kindOf(file)](file);
      if (item) imported.push(item);
    } catch (e) {
      reportProblem(`${file.name} was not imported`, errMsg(e));
    }
  }
  studio().setImporting({ state: 'idle' });
  if (!imported.length) return;
  await checkImported(imported).catch((e: unknown) =>
    reportProblem('The imported files were not checked for doubles and frames', errMsg(e)),
  );
}
