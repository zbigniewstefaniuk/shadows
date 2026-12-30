export class ServerError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export const NOT_ANSWERING = 0;

export async function send(url: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(url, init).catch(() => {
    throw new ServerError('the studio server is not answering', NOT_ANSWERING);
  });
  if (response.ok) return response;
  const { error } = (await response.json().catch(() => ({}))) as { error?: string };
  throw new ServerError(error ?? `the studio server answered ${response.status}`, response.status);
}

export const request = async <T>(url: string, init?: RequestInit): Promise<T> =>
  (await (await send(url, init)).json()) as T;

export const fetchFile = (url: string, init?: RequestInit): Promise<Response> =>
  fetch(url, init).catch(() => fetch(url, init));

export const withJson = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });
