import { useRef, useState, type PointerEvent } from 'react';
import {
  COLOR_PRESETS,
  CURVE_SHAPES,
  canAddStop,
  canRemoveStop,
  colorAtAge,
  flipCurve,
  paintCurve,
  curveFromShape,
  smoothCurve,
  sortedStops,
} from '../../model/lifeCurves.ts';
import type { ColorStop } from '../../model/types.ts';
import {
  COLOR_STOP_REMOVE_DRAG_PX,
  LIFE_CURVE_SAMPLES,
  LIFE_GRADIENT_SAMPLES,
  LIFE_GRAPH_HEIGHT,
  LIFE_GRAPH_WIDTH,
  SIZE_SHAPE_MATCH_TOLERANCE,
} from '../../constants.ts';

interface PaintStroke {
  curve: number[];
  age: number;
  value: number;
}

interface StopDrag {
  stops: ColorStop[];
  index: number;
  startY: number;
}

const pointerShare = (event: PointerEvent<Element>) => {
  const box = event.currentTarget.getBoundingClientRect();
  return {
    across: Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)),
    up: Math.min(1, Math.max(0, 1 - (event.clientY - box.top) / box.height)),
  };
};

interface CurveEditorProps {
  curve: number[];
  axis: string;
  onChange: (curve: number[]) => void;
}

interface ColorStopsEditorProps {
  stops: ColorStop[];
  firstFromPicture: boolean;
  onChange: (stops: ColorStop[]) => void;
}

export const curveShapeName = (curve: readonly number[]) => {
  const match = CURVE_SHAPES.find(shape =>
    curveFromShape(shape).every((value, index) => Math.abs(value - curve[index]) < SIZE_SHAPE_MATCH_TOLERANCE),
  );
  return match ? match.name : 'Custom';
};

const gradientCss = (stops: readonly ColorStop[]) =>
  `linear-gradient(90deg, ${Array.from({ length: LIFE_GRADIENT_SAMPLES }, (_, index) => colorAtAge(stops, index / (LIFE_GRADIENT_SAMPLES - 1))).join(', ')})`;

export function CurveEditor({ curve, axis, onChange }: CurveEditorProps) {
  const stroke = useRef<PaintStroke | null>(null);
  const paintTo = (event: PointerEvent<SVGSVGElement>) => {
    const current = stroke.current;
    if (!current) return;
    const point = pointerShare(event);
    const painted = paintCurve(current.curve, current.age, current.value, point.across, point.up);
    stroke.current = { curve: painted, age: point.across, value: point.up };
    onChange(painted);
  };
  const startPaint = (event: PointerEvent<SVGSVGElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = pointerShare(event);
    stroke.current = { curve, age: point.across, value: point.up };
    paintTo(event);
  };
  const endPaint = () => {
    stroke.current = null;
  };
  const step = LIFE_GRAPH_WIDTH / (LIFE_CURVE_SAMPLES - 1);
  const outline = curve
    .map((value, index) => `${(index * step).toFixed(1)},${(LIFE_GRAPH_HEIGHT - value * LIFE_GRAPH_HEIGHT).toFixed(1)}`)
    .join(' ');
  return (
    <div className="life-editor">
      <div className="life-row">
        <div className="life-graph-box">
          <span className="life-axis-y">{axis}</span>
          <svg
            className="life-graph"
            viewBox={`0 0 ${LIFE_GRAPH_WIDTH} ${LIFE_GRAPH_HEIGHT}`}
            preserveAspectRatio="none"
            onPointerDown={startPaint}
            onPointerMove={paintTo}
            onPointerUp={endPaint}
            onPointerCancel={endPaint}
          >
            {[0.25, 0.5, 0.75].map(share => (
              <line
                key={share}
                className="life-grid"
                x1="0"
                x2={LIFE_GRAPH_WIDTH}
                y1={share * LIFE_GRAPH_HEIGHT}
                y2={share * LIFE_GRAPH_HEIGHT}
              />
            ))}
            <polygon
              className="life-area"
              points={`0,${LIFE_GRAPH_HEIGHT} ${outline} ${LIFE_GRAPH_WIDTH},${LIFE_GRAPH_HEIGHT}`}
            />
            <polyline className="life-line" points={outline} />
          </svg>
          <div className="life-axis-x">
            <span>Birth</span>
            <span>Draw with the mouse</span>
            <span>Death</span>
          </div>
        </div>
        <div className="life-tools">
          {CURVE_SHAPES.map(shape => (
            <button key={shape.name} className="pill" onClick={() => onChange(curveFromShape(shape))}>
              {shape.name}
            </button>
          ))}
          <button className="pill" onClick={() => onChange(flipCurve(curve))}>
            Flip
          </button>
          <button className="pill" onClick={() => onChange(smoothCurve(curve))}>
            Smooth
          </button>
        </div>
      </div>
    </div>
  );
}

export function ColorStopsEditor({ stops, firstFromPicture, onChange }: ColorStopsEditorProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const drag = useRef<StopDrag | null>(null);
  const selected = Math.min(selectedIndex, stops.length - 1);
  const firstIndex = stops.indexOf(sortedStops(stops)[0]);
  const fromLayer = firstFromPicture;
  const saveStops = onChange;
  const replaceStop = (index: number, change: Partial<ColorStop>) =>
    saveStops(stops.map((stop, at) => (at === index ? { ...stop, ...change } : stop)));
  const removeStop = (index: number) => {
    if (!canRemoveStop(stops)) return;
    saveStops(stops.filter((_, at) => at !== index));
    setSelectedIndex(Math.max(0, index - 1));
  };
  const addStop = (event: PointerEvent<HTMLDivElement>) => {
    if (!canAddStop(stops)) return;
    const age = pointerShare(event).across;
    saveStops([...stops, { at: age, color: colorAtAge(stops, age) }]);
    setSelectedIndex(stops.length);
  };
  const startDrag = (event: PointerEvent<HTMLDivElement>, index: number) => {
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    setSelectedIndex(index);
    drag.current = { stops, index, startY: event.clientY };
  };
  const moveDrag = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    const track = event.currentTarget.parentElement;
    if (!current || !track) return;
    const box = track.getBoundingClientRect();
    const age = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    saveStops(current.stops.map((stop, at) => (at === current.index ? { ...stop, at: age } : stop)));
  };
  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    drag.current = null;
    if (current && event.clientY - current.startY > COLOR_STOP_REMOVE_DRAG_PX) removeStop(current.index);
  };
  const flipStops = () => saveStops(stops.map(stop => ({ ...stop, at: 1 - stop.at })));
  const stop = stops[selected];
  return (
    <div className="life-editor">
      <div
        className="stops-bar"
        style={{ background: gradientCss(stops) }}
        title={canAddStop(stops) ? 'Click to add a colour here' : 'Eight colours at most'}
        onPointerDown={addStop}
      />
      <div className="stops-track">
        {stops.map((item, index) => (
          <div
            key={index}
            className={
              'stop-mark' + (index === selected ? ' on' : '') + (fromLayer && index === firstIndex ? ' layer' : '')
            }
            style={{ left: `${item.at * 100}%`, background: item.color }}
            title={
              fromLayer && index === firstIndex ? 'The picture’s own colour' : 'Drag to move · drag down to remove'
            }
            onPointerDown={event => startDrag(event, index)}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          />
        ))}
      </div>
      <div className="life-axis-x">
        <span>Birth</span>
        <span>Click the bar to add a colour</span>
        <span>Death</span>
      </div>
      {stop && (
        <div className="stop-edit">
          <input
            type="color"
            className="stop-color"
            value={stop.color}
            disabled={fromLayer && selected === firstIndex}
            onChange={event => replaceStop(selected, { color: event.target.value })}
          />
          <span className="stop-at">at {Math.round(stop.at * 100)}% of life</span>
          <button className="pill" disabled={!canRemoveStop(stops)} onClick={() => removeStop(selected)}>
            Remove
          </button>
          <button className="pill" onClick={flipStops}>
            Flip
          </button>
        </div>
      )}
      <div className="ramp-chips">
        {COLOR_PRESETS.map(preset => (
          <button
            key={preset.name}
            className="pill swatch"
            onClick={() => {
              saveStops(preset.stops);
              setSelectedIndex(0);
            }}
          >
            <i style={{ background: gradientCss(preset.stops) }} />
            {preset.name}
          </button>
        ))}
      </div>
    </div>
  );
}
