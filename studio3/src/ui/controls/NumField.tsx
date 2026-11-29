/* A number field on Base UI's NumberField: arrow keys step, Shift steps ×10, non-finite input is ignored. */
import { NumberField } from '@base-ui/react/number-field';
import { numberFormat } from './numberFormat.ts';

export function NumField({
  value,
  step,
  min,
  max,
  onChange,
}: {
  value: number | null | undefined;
  step: number;
  min?: number;
  max?: number;
  onChange: (v: number) => void;
}) {
  return (
    <NumberField.Root
      className="numroot"
      value={value ?? null}
      min={min}
      max={max}
      step={step}
      largeStep={step * 10}
      format={numberFormat(step)}
      onValueChange={v => {
        if (v != null && Number.isFinite(v)) onChange(v);
      }}
    >
      <NumberField.Group className="numgroup">
        <NumberField.Input className="num" />
      </NumberField.Group>
    </NumberField.Root>
  );
}
