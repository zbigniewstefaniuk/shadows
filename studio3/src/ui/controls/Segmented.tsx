/* A macOS-style segmented control on a Base UI ToggleGroup: exactly one segment is always chosen. */
import type { ReactNode } from 'react';
import { ToggleGroup } from '@base-ui/react/toggle-group';
import { Toggle } from '@base-ui/react/toggle';

/* segmented control (single choice) */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  small,
}: {
  value: T;
  options: Record<T, ReactNode>;
  onChange: (v: T) => void;
  small?: boolean;
}) {
  return (
    <ToggleGroup
      className={'seg' + (small ? ' small' : '')}
      value={[value]}
      onValueChange={pressed => {
        const next = pressed.find(v => v !== value);
        if (next != null) onChange(next as T);
      }}
    >
      {(Object.entries(options) as [T, ReactNode][]).map(([key, label]) => (
        <Toggle key={key} value={key} className="segbtn">
          {label}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}
