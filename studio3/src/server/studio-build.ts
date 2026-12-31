import { send } from './request.ts';

const ownScript = document.querySelector('script[type="module"][src]')?.getAttribute('src') ?? '';

export async function studioWasUpdated(): Promise<boolean> {
  const page = await (await send('/')).text();
  return !page.includes(ownScript);
}
