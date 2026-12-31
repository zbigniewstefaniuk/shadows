import { Activity, useState } from 'react';
import { PARTICLE_LIFE_GROUP, PARTICLE_LIFE_KEYWORDS } from '../../constants.ts';
import { allClips } from '../../model/layers.ts';
import { LOOK_GROUPS, SCENE_GROUPS } from '../../model/project.ts';
import { useProject, useStudio } from '../../store.ts';
import { Segmented } from '../controls/segmented.tsx';
import { FallOffLife } from './fall-off-life.tsx';
import { ParamGroups, SettingSearch } from './param-groups.tsx';
import { TearMeter } from './tear-meter.tsx';

const PHYSICS_EXTRAS = { [PARTICLE_LIFE_GROUP]: { content: <FallOffLife />, keywords: PARTICLE_LIFE_KEYWORDS } };
const EVERY_GROUP = [...SCENE_GROUPS, ...LOOK_GROUPS];

export function ProjectPanel() {
  const tab = useStudio(s => (s.view.inspector === 'look' ? 'look' : 'physics'));
  const setView = useStudio(s => s.setView);
  const clipCount = useProject(p => allClips(p).length);
  const [query, setQuery] = useState('');
  const [all, setAll] = useState(false);
  const shown = (name: typeof tab) => (tab === name ? 'visible' : 'hidden');
  const groups = { query, all, setAll };
  return (
    <>
      <p className="scope-note">A change here changes all {clipCount} clips.</p>
      <SettingSearch query={query} setQuery={setQuery} all={all} setAll={setAll} />
      {query.trim() ? (
        <ParamGroups tab="found" groups={EVERY_GROUP} extras={PHYSICS_EXTRAS} {...groups} />
      ) : (
        <>
          <div className="project-tabs">
            <Segmented
              value={tab}
              options={{ physics: 'Physics', look: 'Look' }}
              onChange={inspector => setView({ inspector })}
            />
          </div>
          <Activity mode={shown('physics')}>
            <TearMeter />
            <ParamGroups tab="physics" groups={SCENE_GROUPS} extras={PHYSICS_EXTRAS} {...groups} />
          </Activity>
          <Activity mode={shown('look')}>
            <ParamGroups tab="look" groups={LOOK_GROUPS} {...groups} />
          </Activity>
        </>
      )}
    </>
  );
}
