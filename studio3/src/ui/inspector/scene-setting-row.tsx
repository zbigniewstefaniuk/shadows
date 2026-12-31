import type { ReactNode } from 'react';
import { INSIDE_CLIP_S } from '../../constants.ts';
import { clipShownAt } from '../../model/layers.ts';
import { isAnimated } from '../../model/own-settings.ts';
import { changedParams, raySceneMove, withMove } from '../../model/ray-scene.ts';
import { sceneSettingPath } from '../../model/scene-settings.ts';
import { barT, tBar } from '../../model/song.ts';
import type { Clip, RayScene } from '../../model/types.ts';
import type { Move } from '../../ray-tracer/film/types.ts';
import { isStill, type ParamId, PARAMS, type ParamSpec } from '../../ray-tracer/film/worlds.ts';
import { seek, setPlaying } from '../../runtime.ts';
import { currentProject, playState, useProject, useStudio } from '../../store.ts';
import { NumField } from '../controls/num-field.tsx';
import { ParamRow } from '../controls/param-row.tsx';
import { Slider } from '../controls/slider.tsx';
import { clipStartTime } from '../timeline/clips/clip-menu.ts';
import { showGraph } from '../timeline/show-graph.ts';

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
  const path = sceneSettingPath(clip.id, { world: rayScene.world, param });
  const isKeyed = useProject(p => isAnimated(p.anim, path));
  const { from, to } = raySceneMove(rayScene, param);
  if (isStill(param)) return <StillSetting clip={clip} rayScene={rayScene} param={param} />;
  if (!isKeyed && from !== to) return <StartEndSetting clip={clip} rayScene={rayScene} param={param} path={path} />;
  return (
    <SettingFrame clip={clip} rayScene={rayScene} param={param}>
      <ParamRow path={path} span={clip} />
    </SettingFrame>
  );
}

function SettingFrame({ clip, rayScene, param, children }: SceneSettingRowProps & { children: ReactNode }) {
  const forgetScene = useStudio(s => s.forgetScene);
  const isChanged = useProject(({ anim }) => changedParams(clip.id, rayScene, anim).includes(param));
  const { note }: ParamSpec = PARAMS[param];
  return (
    <div className={`scene-setting${isChanged ? ' changed' : ''}`} onPointerDownCapture={() => showClip(clip)}>
      <div className="scene-setting-body">
        {children}
        {note && <small className="scene-setting-note">{note}</small>}
      </div>
      {isChanged && (
        <button
          className="row-more scene-setting-reset"
          title="Back to the scene’s standard value, without keyframes"
          onClick={() => forgetScene(clip.id, rayScene.world, [param])}
        >
          ↺
        </button>
      )}
    </div>
  );
}

function useSetMove({ clip, rayScene, param }: SceneSettingRowProps) {
  const setClip = useStudio(s => s.setClip);
  return (next: Move) => setClip(clip.id, { rayScene: withMove(rayScene, param, next) }, `ray-scene${clip.id}${param}`);
}

function StillSetting(props: SceneSettingRowProps) {
  const { rayScene, param } = props;
  const setMove = useSetMove(props);
  return (
    <SettingFrame {...props}>
      <SceneValue
        name={PARAMS[param].label}
        param={param}
        value={raySceneMove(rayScene, param).from}
        onChange={value => setMove({ from: value, to: value })}
      />
    </SettingFrame>
  );
}

function StartEndSetting({ path, ...props }: SceneSettingRowProps & { path: string }) {
  const { clip, rayScene, param } = props;
  const setMove = useSetMove(props);
  const toggleKey = useStudio(s => s.toggleKey);
  const move = raySceneMove(rayScene, param);
  const setStart = (from: number) => {
    setMove({ ...move, from });
    pauseAt(clipStartTime(clip));
  };
  const setEnd = (to: number) => {
    setMove({ ...move, to });
    pauseAt(barT(clip.end) - INSIDE_CLIP_S);
  };
  const makeKeyframes = () => {
    toggleKey(path, playState().t);
    showGraph(path);
  };
  return (
    <SettingFrame {...props}>
      <div className="scene-setting-title">
        <span>{PARAMS[param].label}</span>
        <button
          className="pill"
          title="Turn this start and end into keyframes with a curve you can bend. The movement stays the same until you change it."
          onClick={makeKeyframes}
        >
          ◇ Edit as keyframes
        </button>
      </div>
      <SceneValue name="Start" param={param} value={move.from} onChange={setStart} />
      <SceneValue name="End" param={param} value={move.to} onChange={setEnd} />
    </SettingFrame>
  );
}

interface SceneValueProps {
  name: string;
  param: ParamId;
  value: number;
  onChange: (value: number) => void;
}

function SceneValue({ name, param, value, onChange }: SceneValueProps) {
  const { min, max, step } = PARAMS[param];
  return (
    <div className="row">
      <div className="lab static" title={name}>
        {name}
      </div>
      <div className="ctl">
        <Slider value={value} min={min} max={max} step={step} onChange={onChange} />
        <NumField value={value} min={min} max={max} step={step} onChange={onChange} />
        <span className="unit" />
      </div>
      <span />
    </div>
  );
}
