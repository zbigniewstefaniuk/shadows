import type { WorldId } from '../../ray-tracer/film/worlds.ts';

const PICTURES = import.meta.glob<string>('./scene-pictures/*.jpg', { eager: true, query: '?url', import: 'default' });

export const scenePictureOf = (world: WorldId): string | undefined => PICTURES[`./scene-pictures/${world}.jpg`];
