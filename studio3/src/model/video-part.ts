import { SOUND_MATCH } from '../constants.ts';
import { bestPlace, type SoundMatch } from './sound-match.ts';
import { clamp } from './song.ts';

export interface VideoPart {
  readonly start: number;
  readonly speed: number;
  readonly duration: number;
  readonly startsAt: number;
  readonly endsAt: number;
}

export type SoundPlace =
  | { readonly kind: 'unheard' }
  | { readonly kind: 'here'; readonly start: number }
  | { readonly kind: 'elsewhere'; readonly heardAt: number };

export const secondsShown = ({ startsAt, endsAt, speed }: VideoPart) => (endsAt - startsAt) * speed;

export const latestStart = (part: VideoPart) => Math.max(0, part.duration - secondsShown(part));

export const fitStart = (part: VideoPart, start: number) => clamp(start, 0, latestStart(part));

export function soundPlace(match: SoundMatch, playing: VideoPart): SoundPlace {
  const part = { ...playing, speed: 1 };
  const best = bestPlace(match);
  if (!best || best.score < SOUND_MATCH.heardScore) return { kind: 'unheard' };
  const here = bestPlace(match, part.startsAt - latestStart(part), part.startsAt);
  if (here && here.score >= best.score * SOUND_MATCH.goodHereShare)
    return { kind: 'here', start: fitStart(part, part.startsAt - here.at) };
  return { kind: 'elsewhere', heardAt: best.at };
}
