/* Library tab for the song: switch between songs, load a new one, and correct its tempo, first downbeat and sections.
   The grid is fixed while the studio runs, so applying a change saves the song's map and reloads the studio
   (the edit is saved first; every song keeps its own edit). */
import { useEffect, useRef, useState } from 'react';
import { useStudio, studio, playState, rememberSong } from '../../store.ts';
import { fetchSongs } from '../../app/useBootProject.ts';
import {
  SONG,
  WYHI_SONG,
  BAR,
  BEAT,
  T0,
  DUR,
  fmt,
  SECTION_KINDS,
  type SectionKind,
  type SongMap,
} from '../../model/song.ts';
import { NumField } from '../controls/NumField.tsx';
import { Popup } from '../controls/Popup.tsx';
import { Section } from '../controls/Section.tsx';
import { errMsg } from '../../util.ts';

type SongSection = SongMap['sections'][number];
/** what the panel edits before it's applied */
interface Draft {
  bpm: number;
  t0: number;
  sections: SongSection[];
}
const draftOf = (s: SongMap): Draft => ({
  bpm: s.bpm,
  t0: s.t0,
  sections: [...s.sections].sort((a, b) => a.bar - b.bar).map(x => ({ ...x })),
});
const sameDraft = (a: Draft, b: Draft) => JSON.stringify(a) === JSON.stringify(b);

/** reload the studio on another (or a corrected) song, once a pending save of the edit has gone through */
function reloadOn(id: string) {
  rememberSong(id);
  window.setTimeout(() => location.reload(), 400);
}
async function serverJson<T>(res: Response): Promise<T> {
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(body.error || `the studio server answered ${res.status}`);
  return body;
}

export function SongTab() {
  const setStatus = useStudio(s => s.setStatus),
    [songs, setSongs] = useState<SongMap[]>([SONG]),
    [draft, setDraft] = useState<Draft>(() => draftOf(SONG)),
    [busy, setBusy] = useState(''),
    fileInput = useRef<HTMLInputElement>(null),
    taps = useRef<number[]>([]);
  useEffect(() => {
    let cancelled = false;
    fetchSongs().then(list => {
      if (!cancelled) setSongs(list);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const changed = !sameDraft(draft, draftOf(SONG)),
    bar = (60 / draft.bpm) * 4;

  const run = async (label: string, work: () => Promise<void>) => {
    setBusy(label);
    try {
      await work();
    } catch (e) {
      studio().setError(errMsg(e));
      window.setTimeout(() => studio().setError(''), 6000);
      setBusy('');
    }
  };
  const load = (file: File) =>
    run(`Loading “${file.name}” and finding its tempo and sections…`, async () => {
      const song = await serverJson<SongMap>(
        await fetch('/api/songs/upload?name=' + encodeURIComponent(file.name), { method: 'POST', body: file }),
      );
      setStatus(`Loaded ${song.name}: ${song.bpm} BPM. Opening it…`);
      reloadOn(song.id);
    });
  const apply = () =>
    run('Saving the song map…', async () => {
      await serverJson(
        await fetch('/api/songs/' + SONG.id, {
          method: 'PUT',
          body: JSON.stringify({ bpm: draft.bpm, t0: draft.t0, sections: draft.sections }),
        }),
      );
      reloadOn(SONG.id);
    });
  const remove = () =>
    run(`Removing ${SONG.name}…`, async () => {
      await serverJson(await fetch('/api/songs/' + SONG.id, { method: 'DELETE' }));
      reloadOn(WYHI_SONG.id);
    });
  const redetect = () =>
    run('Analysing the song again…', async () => {
      await serverJson(await fetch(`/api/songs/${SONG.id}/detect`, { method: 'POST' }));
      reloadOn(SONG.id);
    });

  /* tap tempo: the average of the last taps, restarting after a 2 s pause */
  const tap = () => {
    const now = performance.now(),
      list = taps.current.filter(t => now - t < 2000);
    list.push(now);
    taps.current = list.slice(-12);
    if (taps.current.length >= 4) {
      const span = taps.current[taps.current.length - 1] - taps.current[0];
      setDraft(d => ({ ...d, bpm: Math.round(((60000 * (taps.current.length - 1)) / span) * 100) / 100 }));
    }
  };
  /** the first downbeat moves so a bar line falls exactly on the playhead */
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
        accept="audio/*,.wav,.mp3,.m4a,.flac,.aif,.aiff,.ogg"
        hidden
        onChange={e => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void load(file);
        }}
      />
      {busy && <p className="help song-busy">{busy}</p>}

      <Section title="Songs">
        {songs.map(s => (
          <div
            key={s.id}
            className={'li' + (s.id === SONG.id ? ' on' : '')}
            onClick={() => {
              if (s.id !== SONG.id && !busy) {
                setStatus(`Opening ${s.name}…`);
                reloadOn(s.id);
              }
            }}
            title={s.id === SONG.id ? 'The song the studio is using' : 'Switch to this song (its own edit opens)'}
          >
            <div>
              <div className="nm">{s.name}</div>
              <div className="ds">
                {s.bpm} BPM · {fmt(s.id === SONG.id ? DUR : s.duration)} · {s.sections.length} sections
              </div>
            </div>
          </div>
        ))}
        <div className="actions song-actions">
          <button className="tb prominent" disabled={!!busy} onClick={() => fileInput.current?.click()}>
            Load song…
          </button>
        </div>
        <p className="help">Each song keeps its own edit. Switching saves this one and reloads the studio.</p>
        {SONG.id !== WYHI_SONG.id && (
          <div className="actions song-actions">
            <button
              className="tb danger"
              disabled={!!busy}
              onClick={remove}
              title="Takes this song out of the library (kept in assets/songs/_removed) and opens Where Your Heart Is"
            >
              Remove this song
            </button>
          </div>
        )}
      </Section>

      <Section title="Adjust timing" initiallyOpen={false}>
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
          {SONG.id !== WYHI_SONG.id && (
            <button className="tb" disabled={!!busy} onClick={redetect} title="Find tempo and sections again">
              Detect again
            </button>
          )}
        </div>
        <p className="help">
          Cuts and keys are placed in bars, so they move with the grid. Now: {BAR.toFixed(3)} s a bar, {BEAT.toFixed(3)}{' '}
          s a beat, first downbeat at {T0.toFixed(3)} s.
        </p>
      </Section>

      <Section title={`Edit sections · ${draft.sections.length}`} initiallyOpen={false}>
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
          <button className="tb" disabled={!!busy} onClick={() => setDraft(draftOf(SONG))}>
            Revert
          </button>
          <button className="tb prominent" disabled={!!busy} onClick={apply}>
            Apply
          </button>
        </div>
      )}
    </div>
  );
}
