export const errMsg = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export const serverJson = async <T>(res: Response): Promise<T> => {
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok || j.error) throw new Error(j.error || `the studio server answered ${res.status}`);
  return j;
};
