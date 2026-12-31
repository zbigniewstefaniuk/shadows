export const errMsg = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export const even = (size: number): number => Math.max(2, Math.round(size / 2) * 2);
