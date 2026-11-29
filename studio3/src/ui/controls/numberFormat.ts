/* Display precision for number fields: 0, 1 or 2 decimals, picked from the field's step. */

const fractionDigits = (step: number) => (step >= 1 ? 0 : step >= 0.1 ? 1 : 2);

/* one shared format object per precision: a new object every render makes Base UI rebuild its number formatter */
const NUMBER_FORMATS: Intl.NumberFormatOptions[] = [0, 1, 2].map(digits => ({
  minimumFractionDigits: digits,
  maximumFractionDigits: digits,
  useGrouping: false,
}));

export const numberFormat = (step: number) => NUMBER_FORMATS[fractionDigits(step)];
