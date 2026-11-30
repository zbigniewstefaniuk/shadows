/* A tab of parameter groups (Physics, Look) that stays short: a search field, a jump bar of group chips, and
   accordion groups (one open at a time, or all of them). Each group header counts its settings and the animated ones. */
import { useState } from 'react';
import { useProject } from '../../store.ts';
import { Section } from '../controls/Section.tsx';
import { ParamRow } from '../controls/ParamRow.tsx';
import { WindDirRow } from './WindDirRow.tsx';
import type { ParamGroup, ParamSpec } from '../../model/types.ts';

/** does a setting match the search (its label, its group's title or its help text)? */
export const matches = (q: string, title: string, p: ParamSpec) =>
  !q ||
  p.label.toLowerCase().includes(q) ||
  title.toLowerCase().includes(q) ||
  (p.help ?? '').toLowerCase().includes(q);

export function ParamGroups({ groups, tab }: { groups: ParamGroup[]; tab: string }) {
  const [query, setQuery] = useState(''),
    [open, setOpen] = useState<string | null>(groups[0]?.[0] ?? null),
    [all, setAll] = useState(false);
  /* animated parameter paths, as one string so the selector stays stable between edits */
  const animated = new Set(
    useProject(p =>
      Object.keys(p.anim)
        .filter(k => p.anim[k].length)
        .join('|'),
    ).split('|'),
  );
  const q = query.trim().toLowerCase();
  const shown = groups
    .map(([title, params]) => [title, params.filter(p => matches(q, title, p))] as const)
    .filter(([, params]) => params.length);
  const isOpen = (title: string) => !!q || all || open === title;
  const jump = (title: string) => {
    setOpen(title);
    setAll(false);
    requestAnimationFrame(() =>
      document.getElementById(`grp-${tab}-${title}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }),
    );
  };
  return (
    <>
      <SettingSearch query={query} setQuery={setQuery} all={all} setAll={setAll} />
      {!q && (
        <div className="chips">
          {groups.map(([title, params]) => (
            <button
              key={title}
              className="chip"
              data-pressed={isOpen(title) && !all ? '' : undefined}
              onClick={() => jump(title)}
            >
              {title.split(' · ')[0]}
              {params.some(p => animated.has(p.key)) && <i className="dot" />}
            </button>
          ))}
        </div>
      )}
      {shown.map(([title, params]) => {
        const nAnim = params.filter(p => animated.has(p.key)).length;
        return (
          <Section
            key={title}
            id={`grp-${tab}-${title}`}
            title={title}
            open={isOpen(title)}
            onOpenChange={o => {
              if (q) return;
              if (all) setAll(false);
              setOpen(o ? title : null);
            }}
            right={
              <span className="sh-meta">
                {nAnim > 0 && <span className="sh-anim">{nAnim} animated</span>}
                <span>{params.length}</span>
              </span>
            }
          >
            {params.map(p => (p.key === 'windDir' ? <WindDirRow key="wd" /> : <ParamRow key={p.key} path={p.key} />))}
          </Section>
        );
      })}
      {!shown.length && <div className="empty">No setting matches “{query}”.</div>}
    </>
  );
}

/* the search field and the open-every-group toggle at the top of a settings tab */
export function SettingSearch({
  query,
  setQuery,
  all,
  setAll,
}: {
  query: string;
  setQuery: (q: string) => void;
  all: boolean;
  setAll: (all: boolean) => void;
}) {
  return (
    <div className="ins-tools">
      <label className="search">
        <svg viewBox="0 0 16 16" aria-hidden>
          <circle cx="7" cy="7" r="4.5" />
          <path d="M10.5 10.5L14 14" />
        </svg>
        <input
          placeholder="Find a setting"
          value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Escape') setQuery('');
          }}
        />
        {query && (
          <button className="search-x" title="Clear" onClick={() => setQuery('')}>
            ×
          </button>
        )}
      </label>
      <button
        className={'tb icon small' + (all ? ' on' : '')}
        title={all ? 'Open one group at a time' : 'Open every group'}
        onClick={() => setAll(!all)}
      >
        <svg viewBox="0 0 16 16" aria-hidden>
          {all ? <path d="M4 6l4-3 4 3M4 10l4 3 4-3" /> : <path d="M4 3l4 3 4-3M4 13l4-3 4 3" />}
        </svg>
      </button>
    </div>
  );
}
