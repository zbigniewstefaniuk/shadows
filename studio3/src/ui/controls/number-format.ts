const fractionDigits = (step: number) => (step >= 1 ? 0 : step >= 0.1 ? 1 : 2);

const NUMBER_FORMATS: Intl.NumberFormatOptions[] = [0, 1, 2].map(digits => ({
  minimumFractionDigits: digits,
  maximumFractionDigits: digits,
  useGrouping: false,
}));

export const numberFormat = (step: number) => NUMBER_FORMATS[fractionDigits(step)];
