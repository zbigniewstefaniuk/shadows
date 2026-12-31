const fractionDigits = (step: number) => (step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3);

const NUMBER_FORMATS: Intl.NumberFormatOptions[] = [0, 1, 2, 3].map(digits => ({
  minimumFractionDigits: digits,
  maximumFractionDigits: digits,
  useGrouping: false,
}));

export const numberFormat = (step: number) => NUMBER_FORMATS[fractionDigits(step)];

export function signedMs(seconds: number): string {
  const ms = Math.round(seconds * 1000);
  return `${ms < 0 ? '−' : '+'}${Math.abs(ms)} ms`;
}
