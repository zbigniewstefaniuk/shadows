export const errMsg = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export class ServerError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export const serverJson = async <T>(res: Response): Promise<T> => {
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok || j.error) throw new ServerError(j.error || `the studio server answered ${res.status}`, res.status);
  return j;
};
