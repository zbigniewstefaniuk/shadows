const STEPS: Partial<Record<string, { across: number; down: number }>> = {
  ArrowLeft: { across: -1, down: 0 },
  ArrowRight: { across: 1, down: 0 },
  ArrowUp: { across: 0, down: -1 },
  ArrowDown: { across: 0, down: 1 },
};

interface Move {
  list: HTMLElement;
  from: string | undefined;
  key: string;
}

export const isTileMove = (key: string) => STEPS[key] !== undefined;

export function neighbourTile({ list, from, key }: Move): HTMLElement | undefined {
  const step = STEPS[key];
  const tiles = [...list.querySelectorAll<HTMLElement>('[data-media]')];
  const index = tiles.findIndex(tile => tile.dataset.media === from);
  if (!step || index < 0) return tiles.at(0);
  if (step.across) return tiles[index + step.across];
  const { offsetTop, offsetLeft } = tiles[index];
  const beyond = tiles.filter(tile => Math.sign(tile.offsetTop - offsetTop) === step.down);
  const nextTop = step.down > 0 ? beyond.at(0)?.offsetTop : beyond.at(-1)?.offsetTop;
  return beyond.filter(tile => tile.offsetTop === nextTop && tile.offsetLeft <= offsetLeft).at(-1);
}
