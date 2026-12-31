import type { Palette } from './types.ts';

interface Scheme {
  readonly name: string;
  readonly palette: Palette;
}

export const SCHEMES: readonly Scheme[] = [
  { name: 'Ice and red', palette: { cold: '#92c7e3', coldDeep: '#0c2644', hot: '#ff2e1e', hotDeep: '#600a10' } },
  { name: 'Steel and red', palette: { cold: '#86b9dc', coldDeep: '#0b2a40', hot: '#ff2018', hotDeep: '#560810' } },
  { name: 'Ice and ember', palette: { cold: '#9ed4ea', coldDeep: '#0c2148', hot: '#ff6424', hotDeep: '#7a1010' } },
  { name: 'Cobalt and crimson', palette: { cold: '#6f9dff', coldDeep: '#141266', hot: '#ff1f3f', hotDeep: '#4e0530' } },
  { name: 'Smoke and rust', palette: { cold: '#a9b8c1', coldDeep: '#18252d', hot: '#dd3a20', hotDeep: '#3d0f0a' } },
];

function toLinear(share: number): number {
  return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
}

function linearColor(hex: string): readonly number[] {
  return [1, 3, 5].map(at => toLinear(Number.parseInt(hex.slice(at, at + 2), 16) / 255));
}

export function fadedColor(hex: string, color: number): readonly number[] {
  const channels = linearColor(hex);
  const [red = 0, green = 0, blue = 0] = channels;
  const grey = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  return channels.map(channel => grey + (channel - grey) * color);
}
