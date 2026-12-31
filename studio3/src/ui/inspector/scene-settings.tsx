import { useState } from 'react';
import { changedParams } from '../../model/ray-scene.ts';
import type { Clip, RayScene } from '../../model/types.ts';
import { type ParamId, paramsOf } from '../../ray-tracer/film/worlds.ts';
import { useStudio } from '../../store.ts';
import { Section } from '../controls/section.tsx';
import { Segmented } from '../controls/segmented.tsx';
import { GROUP_OF, SCENE_GROUP_IDS, SCENE_GROUP_LABELS } from './scene-groups.ts';
import { SceneSettingRow } from './scene-setting-row.tsx';

interface SceneSettingsProps {
  clip: Clip;
  rayScene: RayScene;
}

export function SceneSettings({ clip, rayScene }: SceneSettingsProps) {
  const shown = useStudio(s => s.view.sceneSettings);
  const setView = useStudio(s => s.setView);
  const setClip = useStudio(s => s.setClip);
  const changed = changedParams(rayScene);
  const List = shown === 'all' ? GroupedSettings : ChangedSettings;
  return (
    <>
      <div className="scene-settings-bar">
        <Segmented
          small
          value={shown}
          options={{ all: 'All settings', changed: `Changed ${changed.length}` }}
          onChange={sceneSettings => setView({ sceneSettings })}
        />
        {changed.length > 0 && (
          <button
            className="pill"
            title="Put every setting of this scene back to standard. Pictures and words stay."
            onClick={() => setClip(clip.id, { rayScene: { ...rayScene, moves: {} } })}
          >
            Reset all
          </button>
        )}
      </div>
      <List clip={clip} rayScene={rayScene} />
    </>
  );
}

function ChangedSettings({ clip, rayScene }: SceneSettingsProps) {
  const [listed] = useState(() => changedParams(rayScene));
  const changed = changedParams(rayScene);
  const params = paramsOf(rayScene.world).filter(param => listed.includes(param) || changed.includes(param));
  if (!params.length) return <p className="help">Nothing changed yet: this scene runs on its standard settings.</p>;
  return <SettingRows params={params} clip={clip} rayScene={rayScene} />;
}

function GroupedSettings({ clip, rayScene }: SceneSettingsProps) {
  const changed = changedParams(rayScene);
  const groups = SCENE_GROUP_IDS.map(group => ({
    group,
    params: paramsOf(rayScene.world).filter(param => GROUP_OF[param] === group),
    changes: changed.filter(param => GROUP_OF[param] === group).length,
  })).filter(({ params }) => params.length > 0);
  return groups.map(({ group, params, changes }) => (
    <Section
      key={group}
      title={SCENE_GROUP_LABELS[group]}
      remember={`scene-${group}`}
      initiallyOpen={group === 'camera'}
      right={
        <span className="sh-meta">
          {changes > 0 && <span className="scene-changes">{changes} changed</span>}
          <span>{params.length}</span>
        </span>
      }
    >
      <SettingRows params={params} clip={clip} rayScene={rayScene} />
    </Section>
  ));
}

function SettingRows({ params, clip, rayScene }: SceneSettingsProps & { params: readonly ParamId[] }) {
  return params.map(param => <SceneSettingRow key={param} clip={clip} rayScene={rayScene} param={param} />);
}
