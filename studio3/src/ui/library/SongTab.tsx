import { useIsMutating, useMutation } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { useStudio, playState, studio } from '../../store.ts';
import { flushSave } from '../../store/persistence.ts';
import { acceptOf, importFiles } from '../../app/importFiles.ts';
import { reopenProject } from '../../app/openProject.ts';
import { detectSong, removeSong, saveSongMap, useSongs } from '../../server/songs.ts';
import { SONG, BAR, BEAT, T0, DUR, fmt, SECTION_KINDS, type SectionKind, type SongMap } from '../../model/song.ts';
import { NumField } from '../controls/NumField.tsx';
import { Popup } from '../controls/Popup.tsx';
import { Section } from '../controls/Section.tsx';
import { MAX_BEATS_PER_BAR } from '../../constants.ts';
import { RemoveSongDialog } from './RemoveSongDialog.tsx';

type SongSection = SongMap['sections'][number];
interface Draft {
  bpm: number;
  beatsPerBar: number;
  t0: number;
  sections: SongSection[];
}
const draftOf = (s: SongMap): Draft => ({
  bpm: s.bpm,
  beatsPerBar: s.beatsPerBar,
  t0: s.t0,
  sections: [...s.sections].sort((a, b) => a.bar - b.bar).map(x => ({ ...x })),
});
const sameDraft = (a: Draft, b: Draft) => JSON.stringify(a) === JSON.stringify(b);

export function SongTab() {
  const songs = useSongs();
  const importing = useStudio(s => s.importing);
  const [draft, setDraft] = useState<Draft>(() => draftOf(SONG));
  const busy = useIsMutating() > 0 || importing.state === 'working';
  const [removing, setRemoving] = useState<SongMap | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const taps = useRef<number[]>([]);
  const changed = !sameDraft(draft, draftOf(SONG));
  const bar = (60 / draft.bpm) * draft.beatsPerBar;

  const apply = useMutation({
    mutationFn: async (map: Draft) => {
      await flushSave();
      await saveSongMap(SONG.id, map);
      await reopenProject();
    },
    meta: { doing: 'Saving the song map…', failed: 'The song was not changed' },
  });
  const redetect = useMutation({
    mutationFn: async () => {
      await flushSave();
      await detectSong(SONG.id);
      await reopenProject();
    },
    meta: { doing: 'Analysing the song again…', failed: 'The song was not analysed' },
  });
  const remove = useMutation({
    mutationFn: async ({ id }: SongMap) => {
      const wasPlayed = id === SONG.id;
      await flushSave();
      await removeSong(id);
      if (wasPlayed) await reopenProject();
    },
    onSuccess: (_reply, { name }) => {
      studio().setStatus(`Removed ${name}. Its files are in assets/songs/_removed.`);
      setRemoving(null);
    },
    meta: { doing: 'Removing the song…', failed: 'The song was not removed' },
  });

  const tap = () => {
    const now = performance.now();
    const list = taps.current.filter(t => now - t < 2000);
    list.push(now);
    taps.current = list.slice(-12);
    if (taps.current.length >= 4) {
      const span = taps.current[taps.current.length - 1] - taps.current[0];
      setDraft(d => ({ ...d, bpm: Math.round(((60000 * (taps.current.length - 1)) / span) * 100) / 100 }));
    }
  };
  const downbeatAtPlayhead = () => {
    const t = playState().t;
    setDraft(d => ({ ...d, t0: Math.round((t - Math.floor(t / bar) * bar) * 1000) / 1000 }));
  };
  const nudge = (seconds: number) =>
    setDraft(d => ({ ...d, t0: Math.round(((((d.t0 + seconds) % bar) + bar) % bar) * 1000) / 1000 }));
  const setSection = (i: number, patch: Partial<SongSection>) =>
    setDraft(d => ({ ...d, sections: d.sections.map((s, k) => (k === i ? { ...s, ...patch } : s)) }));
  const addSectionAtPlayhead = () => {
    const at = Math.round((playState().t - draft.t0) / bar);
    if (draft.sections.some(s => s.bar === at)) return;
    setDraft(d => ({
      ...d,
      sections: [...d.sections, { bar: at, label: 'Section', kind: 'section' as SectionKind }].sort(
        (a, b) => a.bar - b.bar,
      ),
    }));
  };

  return (
    <div className="list song-tab">
      <input
        ref={fileInput}
        type="file"
        accept={acceptOf('song')}
        hidden
        onChange={e => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          void importFiles(files);
        }}
      />
      {importing.state === 'working' && <p className="help song-busy">Importing “{importing.fileName}”…</p>}
      {redetect.isPending && <p className="help song-busy">Analysing the song again…</p>}

      <Section title="Songs" remember="songs">
        {songs.map(s => (
          <div
            key={s.id}
            className={'li' + (s.id === SONG.id ? ' on' : '')}
            title={s.id === SONG.id ? "The open project's song" : undefined}
          >
            <div className="li-main">
              <div className="nm">{s.name}</div>
              <div className="ds">
                {s.bpm} BPM · {fmt(s.id === SONG.id ? DUR : s.duration)} · {s.sections.length} sections
              </div>
            </div>
            <Link className="tb" title={`Start a project on ${s.name}`} to="/new" search={{ song: s.id }}>
              New project
            </Link>
            <button
              className="li-remove"
              title={`Remove ${s.name}`}
              aria-label={`Remove ${s.name}`}
              disabled={busy}
              onClick={() => setRemoving(s)}
            >
              <svg viewBox="0 0 16 16" aria-hidden>
                <path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 8.5h5.6l.7-8.5M7 7v4M9 7v4" />
              </svg>
            </button>
          </div>
        ))}
        <div className="actions song-actions">
          <button className="tb prominent" disabled={busy} onClick={() => fileInput.current?.click()}>
            Import song…
          </button>
        </div>
        <p className="help">
          You can also drop a song anywhere in the window. Each project has its own song, picked when you make the
          project.
        </p>
      </Section>
      {removing && (
        <RemoveSongDialog
          song={removing}
          busy={busy}
          onCancel={() => setRemoving(null)}
          onRemove={song => remove.mutate(song)}
        />
      )}

      <Section title="Adjust timing" initiallyOpen={false} remember="song-timing">
        <div className="row">
          <div className="lab static">Tempo</div>
          <div className="ctl">
            <NumField
              value={draft.bpm}
              step={0.01}
              min={60}
              max={220}
              onChange={v => setDraft(d => ({ ...d, bpm: v }))}
            />
            <button className="tb" onClick={tap} title="Tap along with the beat (4+ taps)">
              Tap
            </button>
          </div>
        </div>
        <div className="row">
          <div className="lab static">Beats per bar</div>
          <div className="ctl">
            <NumField
              value={draft.beatsPerBar}
              step={1}
              min={1}
              max={MAX_BEATS_PER_BAR}
              onChange={v => setDraft(d => ({ ...d, beatsPerBar: Math.round(v) }))}
            />
          </div>
        </div>
        <div className="row">
          <div className="lab static">First downbeat</div>
          <div className="ctl">
            <NumField value={draft.t0} step={0.001} min={0} max={30} onChange={v => setDraft(d => ({ ...d, t0: v }))} />
            <span className="unit">s</span>
          </div>
        </div>
        <div className="song-nudge-row">
          <div className="lab static">Nudge the grid</div>
          <div className="seg song-nudge">
            <button className="tb" onClick={() => nudge(-(60 / draft.bpm))} title="One beat earlier">
              −1 beat
            </button>
            <button className="tb" onClick={() => nudge(-0.01)} title="10 ms earlier">
              −10 ms
            </button>
            <button className="tb" onClick={() => nudge(0.01)} title="10 ms later">
              +10 ms
            </button>
            <button className="tb" onClick={() => nudge(60 / draft.bpm)} title="One beat later">
              +1 beat
            </button>
          </div>
        </div>
        <div className="actions song-actions">
          <button className="tb" onClick={downbeatAtPlayhead} title="Scrub to a bar's first beat, then click">
            Downbeat at playhead
          </button>
          <button
            className="tb"
            disabled={busy}
            onClick={() => redetect.mutate()}
            title="Find tempo and sections again"
          >
            Detect again
          </button>
        </div>
        <p className="help">
          Cuts and keys are placed in bars, so they move with the grid. Now: {BAR.toFixed(3)} s a bar, {BEAT.toFixed(3)}{' '}
          s a beat, first downbeat at {T0.toFixed(3)} s.
        </p>
      </Section>

      <Section title={`Edit sections · ${draft.sections.length}`} initiallyOpen={false} remember="song-sections">
        {draft.sections.map((s, i) => (
          <div key={i} className="row song-section">
            <div className="ctl">
              <NumField value={s.bar + 1} step={1} min={0} max={999} onChange={v => setSection(i, { bar: v - 1 })} />
              <input
                className="num song-label"
                value={s.label}
                onChange={e => setSection(i, { label: e.target.value })}
                aria-label="Section name"
              />
              <Popup<SectionKind> value={s.kind} options={SECTION_KINDS} onChange={kind => setSection(i, { kind })} />
              <button
                className="tb"
                disabled={draft.sections.length < 2}
                onClick={() => setDraft(d => ({ ...d, sections: d.sections.filter((_, k) => k !== i) }))}
                title="Remove this section"
              >
                ×
              </button>
            </div>
          </div>
        ))}
        <div className="actions song-actions">
          <button className="tb" onClick={addSectionAtPlayhead}>
            Add at playhead
          </button>
        </div>
        <p className="help">
          Bar numbers as on the ruler. The film reacts to the kinds: drops hit, a gap slows time, a build winds up into
          the drop after it.
        </p>
      </Section>

      {changed && (
        <div className="actions song-actions song-apply">
          <span className="song-changed">Unsaved timing changes</span>
          <button className="tb" disabled={busy} onClick={() => setDraft(draftOf(SONG))}>
            Revert
          </button>
          <button className="tb prominent" disabled={busy} onClick={() => apply.mutate(draft)}>
            Apply
          </button>
        </div>
      )}
    </div>
  );
}
