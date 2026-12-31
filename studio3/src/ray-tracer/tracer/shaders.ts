import type { WorldId } from '../film/worlds.ts';
import addGlow from './add-glow.glsl?raw';
import average from './average.glsl?raw';
import base from './base.glsl?raw';
import denoise from './denoise.glsl?raw';
import grade from './grade.glsl?raw';
import grow from './grow.glsl?raw';
import hall from './hall.glsl?raw';
import laserLight from './laser-light.glsl?raw';
import light from './light.glsl?raw';
import panels from './panels.glsl?raw';
import pillars from './pillars.glsl?raw';
import relief from './relief.glsl?raw';
import screens from './screens.glsl?raw';
import screen from './screen.vert.glsl?raw';
import shrink from './shrink.glsl?raw';
import slats from './slats.glsl?raw';
import tubes from './tubes.glsl?raw';
import digits from './digits.glsl?raw';
import beams from './worlds/beams.glsl?raw';
import blinds from './worlds/blinds.glsl?raw';
import ceiling from './worlds/ceiling.glsl?raw';
import cells from './worlds/cells.glsl?raw';
import clip from './worlds/clip.glsl?raw';
import corridor from './worlds/corridor.glsl?raw';
import cut from './worlds/cut.glsl?raw';
import gallery from './worlds/gallery.glsl?raw';
import gate from './worlds/gate.glsl?raw';
import lamp from './worlds/lamp.glsl?raw';
import mirror from './worlds/mirror.glsl?raw';
import passage from './worlds/passage.glsl?raw';
import passageParts from './worlds/passage-parts.glsl?raw';
import screenWorld from './worlds/screen.glsl?raw';
import sun from './worlds/sun.glsl?raw';
import tube from './worlds/tube.glsl?raw';
import words from './worlds/words.glsl?raw';

const traced = (world: string) => [base, world, light].join('\n');

export const VERTEX_SHADER = screen;

export const WORLD_SHADERS: Readonly<Record<WorldId, string>> = {
  corridor: traced(pillars + hall + slats + corridor),
  tube: traced(tubes + tube),
  gate: traced(gate),
  beams: traced(laserLight + beams),
  ceiling: traced(ceiling),
  words: traced(words),
  sun: traced(screens + panels + sun),
  blinds: traced(screens + panels + slats + blinds),
  lamp: traced(screens + panels + lamp),
  passage: traced(pillars + passageParts + screens + panels + tubes + passage),
  gallery: traced(screens + gallery),
  mirror: traced(tubes + laserLight + mirror),
  screen: traced(pillars + hall + laserLight + digits + relief + screenWorld),
  cells: traced(laserLight + digits + cells),
  cut: traced(laserLight + relief + cut),
  clip,
};

export const FINISH_SHADERS = { average, denoise, addGlow, shrink, grow, grade } as const;
export type FinishStep = keyof typeof FINISH_SHADERS;
