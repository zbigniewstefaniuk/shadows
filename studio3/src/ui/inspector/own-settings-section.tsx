import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { OWN_SETTINGS_SECTION } from '../../constants.ts';
import { canBeOwn, isMotion, ownKeysOf } from '../../model/own-settings.ts';
import { clipPath } from '../../model/param-path.ts';
import { LOOK_GROUPS, SCENE_GROUPS } from '../../model/project.ts';
import type { Clip } from '../../model/types.ts';
import { useProject, useStudio } from '../../store.ts';
import { ParamRow } from '../controls/param-row.tsx';
import { Section } from '../controls/section.tsx';
import { matches } from './param-groups.tsx';

const OFFERED = [...SCENE_GROUPS, ...LOOK_GROUPS].flatMap(({ title, params }) =>
  params.filter(({ key }) => canBeOwn(key)).map(param => ({ title, param })),
);

export function OwnSettingsSection({ clip }: { clip: Clip }) {
  const own = useProject(useShallow(p => ownKeysOf(p.anim, clip).filter(key => !isMotion(key))));
  return (
    <Section
      title="Only in this clip"
      id={OWN_SETTINGS_SECTION}
      remember={OWN_SETTINGS_SECTION}
      right={<span className="sh-meta">{own.length > 0 && <span>{own.length}</span>}</span>}
    >
      {own.length === 0 && (
        <p className="help">
          Particles, wind, lens and colour follow the whole project. Add a setting here to change it for this clip only.
        </p>
      )}
      {own.map(key => (
        <ParamRow key={key} path={clipPath(clip.id, key)} span={clip} />
      ))}
      <SettingPicker key={clip.id} clipId={clip.id} taken={own} />
    </Section>
  );
}

function SettingPicker({ clipId, taken }: { clipId: string; taken: readonly string[] }) {
  const [query, setQuery] = useState<string | null>(null);
  const setOnlyHere = useStudio(s => s.setOnlyHere);
  if (query === null)
    return (
      <button className="pill" onClick={() => setQuery('')}>
        + Add a setting
      </button>
    );
  const wanted = query.trim().toLowerCase();
  const offers = OFFERED.filter(({ title, param }) => !taken.includes(param.key) && matches(wanted, title, param));
  return (
    <div className="setting-picker">
      <input
        autoFocus
        className="num"
        placeholder="Find a setting, e.g. size"
        value={query}
        onChange={e => setQuery(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Escape') setQuery(null);
        }}
      />
      <div className="setting-offers">
        {offers.map(({ title, param }) => (
          <button
            key={param.key}
            title={param.help}
            onClick={() => {
              setOnlyHere(clipId, param.key);
              setQuery(null);
            }}
          >
            <span>{param.label}</span>
            <small>{title}</small>
          </button>
        ))}
        {offers.length === 0 && <p className="help">No setting matches “{query}”.</p>}
      </div>
    </div>
  );
}
