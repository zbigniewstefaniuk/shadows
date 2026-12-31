import { IMPORTED_NAME_LENGTH } from '../constants.ts';
import type { MediaItem } from './types.ts';

interface FileFacts {
  id: string;
  width: number;
  height: number;
  bytes: number;
  framed: boolean;
}
interface TwinFault {
  kind: 'twin';
  drop: FileFacts;
  keep: FileFacts;
}
export type MediaFault = TwinFault | { kind: 'frame' | 'unreadable'; id: string };

export interface Twins {
  fault: TwinFault;
  drop: MediaItem;
  keep: MediaItem;
}
export interface Untidy {
  unreadable: MediaItem[];
  twins: Twins[];
  frames: MediaItem[];
  names: MediaItem[];
}

const LONG_NUMBER = /\d{6,}/;
const RANDOM_LETTERS = /\b(?=\w*\d)(?=\w*\p{L})\w{8,}\b/u;
const CAMERA_NAME = /^(img|vid|dsc|dscn|mov|mvi|pxl)\b/i;

function saysNothing({ label, fine }: MediaItem): boolean {
  if (fine?.includes('name')) return false;
  const wasCutOff = label.length === IMPORTED_NAME_LENGTH;
  return wasCutOff || [LONG_NUMBER, RANDOM_LETTERS, CAMERA_NAME].some(pattern => pattern.test(label));
}

export const mediaIdsOfFault = (fault: MediaFault): string[] =>
  fault.kind === 'twin' ? [fault.drop.id, fault.keep.id] : [fault.id];

export function findUntidy(media: readonly MediaItem[], faults: readonly MediaFault[]): Untidy {
  const itemOf = (id: string) => media.filter(item => item.id === id);
  const having = (kind: 'frame' | 'unreadable') =>
    faults.flatMap(fault => (fault.kind === kind ? itemOf(fault.id) : []));
  const twins = faults.flatMap(fault => {
    if (fault.kind !== 'twin') return [];
    return itemOf(fault.drop.id).flatMap(drop => itemOf(fault.keep.id).map((keep): Twins => ({ fault, drop, keep })));
  });
  const unreadable = having('unreadable');
  const leaving = new Set([...unreadable, ...twins.map(({ drop }) => drop)]);
  return {
    unreadable,
    twins,
    frames: having('frame'),
    names: media.filter(item => saysNothing(item) && !leaving.has(item)),
  };
}
