/* A horizontal slider on Base UI's Slider: live onChange while dragging, onCommit when released. */
import { Slider as BaseSlider } from '@base-ui/react/slider';

export function Slider({
  value,
  min,
  max,
  step,
  onChange,
  onCommit,
}: {
  value: number | null | undefined;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  onCommit?: () => void;
}) {
  return (
    <BaseSlider.Root
      className="slider"
      value={value ?? min}
      min={min}
      max={max}
      step={step}
      onValueChange={v => onChange(Array.isArray(v) ? v[0] : v)}
      onValueCommitted={() => onCommit?.()}
    >
      <BaseSlider.Control className="sl-control">
        <BaseSlider.Track className="trk">
          <BaseSlider.Indicator className="fill" />
          <BaseSlider.Thumb className="knob" />
        </BaseSlider.Track>
      </BaseSlider.Control>
    </BaseSlider.Root>
  );
}
