/* A labelled slider + number field row for plain numeric props (not animatable params). */
import { NumField } from '../controls/NumField.tsx';
import { Slider } from '../controls/Slider.tsx';

interface NumRowProps {
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  help?: string;
}

export function NumRow({ label, unit, value, min, max, step, onChange, help }: NumRowProps) {
  return (
    <div className="row" title={help || ''}>
      <div className="lab static">{label}</div>
      <div className="ctl">
        <Slider value={value} min={min} max={max} step={step} onChange={onChange} />
        <NumField value={value} step={step} min={min} max={max} onChange={onChange} />
        <span className="unit">{unit}</span>
      </div>
      <span />
    </div>
  );
}
