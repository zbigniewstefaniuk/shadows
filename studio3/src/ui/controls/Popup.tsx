/* A macOS pop-up button on a Base UI Select, over a flat option map or labelled option groups. */
import { Select } from '@base-ui/react/select';
import { Check } from './icons.tsx';

/** a pop-up option: its label, or anything with a label (camera presets, looks…) */
export type PopupOption = string | { label: string };
export type PopupGroup = readonly [label: string, options: Record<string, PopupOption>];

const labelOf = (option: PopupOption) => (typeof option === 'string' ? option : option.label);

/* pop-up button (macOS: the menu opens over the button, aligned to the chosen item) */
export function Popup<T extends string>({
  value,
  options,
  onChange,
  groups,
}: {
  value: T;
  onChange: (v: T) => void;
} & (
  | { options: Partial<Record<T, PopupOption>>; groups?: undefined }
  | { groups: PopupGroup[]; options?: undefined }
)) {
  const entries = (groups ? groups.flatMap(([, group]) => Object.entries(group)) : Object.entries(options ?? {})) as [
    string,
    PopupOption,
  ][];
  const items = entries.map(([key, option]) => ({ value: key, label: labelOf(option) }));
  const renderItem = ([key, option]: [string, PopupOption]) => (
    <Select.Item key={key} value={key} className="bsel-item">
      <Select.ItemIndicator className="bsel-check">
        <Check />
      </Select.ItemIndicator>
      <Select.ItemText>{labelOf(option)}</Select.ItemText>
    </Select.Item>
  );
  return (
    <Select.Root
      value={value as string}
      items={items}
      onValueChange={v => {
        if (v != null && v !== value) onChange(v as T);
      }}
    >
      <Select.Trigger className="pop">
        <Select.Value className="pop-val" />
        <Select.Icon className="pop-icon">
          <svg viewBox="0 0 8 12">
            <path d="M1 4l3-3 3 3M1 8l3 3 3-3" />
          </svg>
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner className="bsel-pos" sideOffset={4}>
          <Select.Popup className="bsel-pop">
            <Select.List>
              {groups
                ? groups.map(([label, group]) => (
                    <Select.Group key={label}>
                      <Select.GroupLabel className="bsel-glabel">{label}</Select.GroupLabel>
                      {Object.entries(group).map(renderItem)}
                    </Select.Group>
                  ))
                : entries.map(renderItem)}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}
