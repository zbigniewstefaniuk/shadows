import type { KeyShape } from '../../model/ease.ts';
import type { ParamId, WorldId } from './worlds.ts';

export interface Move {
  readonly from: number;
  readonly to: number;
  readonly curve?: readonly Readonly<KeyShape>[];
}

export interface ClipCut {
  readonly name: string;
  readonly start: number;
  readonly speed: number;
  readonly depth?: string;
}

export type ClipSlot = 'clip' | 'left' | 'right';

export interface Shot {
  readonly world: WorldId;
  readonly moves: Readonly<Partial<Record<ParamId, Move>>>;
  readonly clip?: ClipCut;
  readonly left?: ClipCut;
  readonly right?: ClipCut;
  readonly words?: string;
  readonly person?: string;
}

export interface Palette {
  readonly cold: string;
  readonly coldDeep: string;
  readonly hot: string;
  readonly hotDeep: string;
}

export interface Grade {
  readonly exposure: number;
  readonly contrast: number;
  readonly glow: number;
  readonly grain: number;
  readonly vignette: number;
}

export interface Neighbour {
  readonly shot: Pick<Shot, 'world' | 'moves'>;
  readonly start: number;
  readonly end: number;
}

export interface PlacedShot extends Neighbour {
  readonly shot: Shot;
  readonly before?: Neighbour;
  readonly after?: Neighbour;
}

export interface Melt extends PlacedShot {
  readonly share: number;
}

export interface Film extends PlacedShot {
  readonly palette: Palette;
  readonly grade: Grade;
  readonly melt?: Melt;
}
