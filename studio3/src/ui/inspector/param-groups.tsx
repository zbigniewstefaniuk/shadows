import { useState, type ReactNode } from 'react';
import { useProject } from '../../store.ts';
import { Section } from '../controls/section.tsx';
import { ParamRow } from '../controls/param-row.tsx';
import { WindDirRow } from './wind-dir-row.tsx';
import type { ParamGroup, ParamSpec } from '../../model/types.ts';

interface GroupExtra {
  content: ReactNode;
  keywords: string;
}

export const matches = (q: string, title: string, p: ParamSpec) =>
  !q ||
  p.label.toLowerCase().includes(q) ||
  title.toLowerCase().includes(q) ||
  (p.help ?? '').toLowerCase().includes(q);

export function ParamGroups({
  groups,
  tab,
  extras = {},
}: {
  groups: ParamGroup[];
  tab: string;
  extras?: Record<string, GroupExtra>;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string | null>(groups[0]?.title ?? null);
  const [all, setAll] = useState(false);
  const animated = new Set(
    useProject(p =>
      Object.keys(p.anim)
        .filter(k => p.anim[k].length)
        .join('|'),
    ).split('|'),
  );
  const q = query.trim().toLowerCase();
  const shown = groups
    .map(({ title, params }) => ({ title, params: params.filter(p => matches(q, title, p)) }))
    .filter(group => {
      const extra = extras[group.title];
      return (
        group.params.length > 0 || (!!extra && (!q || `${group.title} ${extra.keywords}`.toLowerCase().includes(q)))
      );
    });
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
          {groups.map(({ title, params }) => (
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
      {shown.map(({ title, params }) => {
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
                {params.length > 0 && <span>{params.length}</span>}
              </span>
            }
          >
            {params.map(p => (p.key === 'windDir' ? <WindDirRow key="wd" /> : <ParamRow key={p.key} path={p.key} />))}
            {extras[title]?.content}
          </Section>
        );
      })}
      {!shown.length && <div className="empty">No setting matches “{query}”.</div>}
    </>
  );
}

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
