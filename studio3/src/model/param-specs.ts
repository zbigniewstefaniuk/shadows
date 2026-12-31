import type { BoolSpec, ColorSpec, FigureSpec, NumSpec, ParamSpec, ParamValue, SelectSpec } from './types.ts';

export const numberParam = (
  key: string,
  label: string,
  min: number,
  max: number,
  step: number,
  unit: string,
  def: number,
  anim = false,
  help = '',
): NumSpec => ({ key, label, type: 'num', min, max, step, unit, def, anim, help });
export const selectParam = (
  key: string,
  label: string,
  options: Record<string, string>,
  def: string,
  help = '',
): SelectSpec => ({
  key,
  label,
  type: 'select',
  options,
  def,
  help,
});
export const colorParam = (key: string, label: string, def: string): ColorSpec => ({ key, label, type: 'color', def });
export const figureParam = (key: string, label: string, def: string, help: string): FigureSpec => ({
  key,
  label,
  type: 'figure',
  def,
  help,
});
export const toggleParam = (key: string, label: string, def: boolean, help = ''): BoolSpec => ({
  key,
  label,
  type: 'bool',
  def,
  help,
});

export const defaultsOf = (specs: readonly ParamSpec[]): Record<string, ParamValue> =>
  Object.fromEntries(specs.map(({ key, def }) => [key, def]));
