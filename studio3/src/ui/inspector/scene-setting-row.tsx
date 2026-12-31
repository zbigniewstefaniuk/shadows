import { useState } from 'react';
import { INSIDE_CLIP_S } from '../../constants.ts';
import { clipShownAt } from '../../model/layers.ts';
import { changedParams, raySceneMove, withMove, withStandard } from '../../model/ray-scene.ts';
import { barT, tBar } from '../../model/song.ts';
import type { Clip, RayScene } from '../../model/types.ts';
import type { Move } from '../../ray-tracer/film/types.ts';
import { isStill, type ParamId, PARAMS, type ParamSpec } from '../../ray-tracer/film/worlds.ts';
import { seek, setPlaying } from '../../runtime.ts';
import { currentProject, playState, useStudio } from '../../store.ts';
import { NumField } from '../controls/num-field.tsx';
import { Slider } from '../controls/slider.tsx';
import { clipStartTime } from '../timeline/clips/clip-menu.ts';

type Shape = 'held' | 'moving';

function pauseAt(time: number) {
  setPlaying(false);
  seek(time);
}

function showClip(clip: Clip) {
  const shown = clipShownAt(currentProject(), tBar(playState().t));
  if (shown.id !== clip.id) seek(clipStartTime(clip));
}

interface SceneSettingRowProps {
  clip: Clip;
  rayScene: RayScene;
  param: ParamId;
}

export function SceneSettingRow({ clip, rayScene, param }: SceneSettingRowProps) {
  const [shape, setShape] = useState<Shape>('held');
  const setClip = useStudio(s => s.setClip);
  const spec: ParamSpec = PARAMS[param];
  const move = raySceneMove(rayScene, param);
  const isMoving = !isStill(param) && (shape === 'moving' || move.from !== move.to);
  const isChanged = changedParams(rayScene).includes(param);
  const setMove = (next: Move) =>
    setClip(clip.id, { rayScene: withMove(rayScene, param, next) }, `ray-scene${clip.id}${param}`);
  const hold = (value: number) => {
    setMove({ from: value, to: value });
    showClip(clip);
  };
  const setStart = (from: number) => {
    setMove({ ...move, from });
    pauseAt(clipStartTime(clip));
  };
  const setEnd = (to: number) => {
    setMove({ ...move, to });
    pauseAt(barT(clip.end) - INSIDE_CLIP_S);
  };
  const switchShape = () => {
    setShape(isMoving ? 'held' : 'moving');
    if (move.from !== move.to) hold(move.from);
  };
  const reset = () => {
    setShape('held');
    setClip(clip.id, { rayScene: withStandard(rayScene, param) });
  };
  return (
    <div className={`scene-setting${isChanged ? ' changed' : ''}`}>
      <div className="scene-setting-name">
        {spec.label}
        {spec.note && <small>{spec.note}</small>}
      </div>
      <div className="scene-setting-values">
        {isMoving ? (
          <>
            <SceneValue name="Start" spec={spec} value={move.from} onChange={setStart} />
            <SceneValue name="End" spec={spec} value={move.to} onChange={setEnd} />
          </>
        ) : (
          <SceneValue spec={spec} value={move.from} onChange={hold} />
        )}
      </div>
      {!isStill(param) && (
        <button
          className="row-more scene-setting-move"
          aria-pressed={isMoving}
          title={isMoving ? 'Hold the start value for the whole clip' : 'Move it: set a start and an end'}
          onClick={switchShape}
        >
          →
        </button>
      )}
      {isChanged && (
        <button className="row-more scene-setting-reset" title="Back to the scene’s standard value" onClick={reset}>
          ↺
        </button>
      )}
    </div>
  );
}

interface SceneValueProps {
  name?: string;
  spec: ParamSpec;
  value: number;
  onChange: (value: number) => void;
}

function SceneValue({ name, spec: { min, max, step }, value, onChange }: SceneValueProps) {
  return (
    <div className="scene-value">
      {name && <span>{name}</span>}
      <Slider value={value} min={min} max={max} step={step} onChange={onChange} />
      <NumField value={value} min={min} max={max} step={step} onChange={onChange} />
    </div>
  );
}
