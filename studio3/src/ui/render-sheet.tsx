import { useQuery } from '@tanstack/react-query';
import { useEffect, useEffectEvent, useState } from 'react';
import { useStudio, useProject } from '../store.ts';
import { Dialog } from '@base-ui/react/dialog';
import { Popup } from './controls/popup.tsx';
import {
  runtime,
  renderRange,
  measureRender,
  masterBytes,
  renderPresets,
  type RenderPresetName,
  type RenderProgress,
  type RenderState,
} from '../runtime.ts';
import { barT, tBar, DUR, fmt, SECTIONS, SONG } from '../model/song.ts';
import { findClip } from '../model/layers.ts';
import type { Clip } from '../model/types.ts';
import { ratioLabel } from '../model/project.ts';
import { LEGACY_STORAGE, RENDER_SETTINGS_KEY } from '../constants.ts';
import { showSongs } from '../app/show-songs.ts';
import { songLengthQuery } from '../server/songs.ts';

const fmtDur = (s: number) => {
  if (s >= 3600) return `${Math.floor(s / 3600)} h ${String(Math.round((s % 3600) / 60)).padStart(2, '0')} min`;
  if (s >= 90) return `${Math.round(s / 60)} min`;
  return `${Math.max(1, Math.round(s))} s`;
};

function lastChoice(): { range: string; quality: RenderPresetName } {
  try {
    const v: unknown = JSON.parse(
      localStorage.getItem(RENDER_SETTINGS_KEY) ?? localStorage.getItem(LEGACY_STORAGE.renderKey) ?? 'null',
    );
    if (v && typeof v === 'object' && 'range' in v && 'quality' in v) {
      const { range, quality } = v;
      if (typeof range === 'string' && (quality === 'draft' || quality === 'final' || quality === 'master'))
        return { range, quality };
    }
  } catch {}
  return { range: 'song', quality: 'draft' };
}
const rememberChoice = (range: string, quality: RenderPresetName) =>
  localStorage.setItem(RENDER_SETTINGS_KEY, JSON.stringify({ range, quality }));

function rangeSeconds(range: string, selectedClip: Clip | undefined): [t0: number, t1: number] {
  if (range === 'song') return [0, DUR];
  if (range === 'clip' && selectedClip)
    return [Math.max(0, barT(selectedClip.start)), Math.min(DUR, barT(selectedClip.end))];
  const s = SECTIONS[+range.slice(1)];
  return [Math.max(0, barT(s[0])), Math.min(DUR, barT(s[1]))];
}

export function RenderSheet({ onClose }: { onClose: () => void }) {
  const project = useProject(p => p);
  const selection = useStudio(s => s.selection);
  const selectedClip = selection.kind === 'clip' ? findClip(project, selection.id) : undefined;
  const ranges: Record<string, string> = {
    song: 'Whole song',
    ...(selectedClip ? { clip: 'Selected clip' } : {}),
    ...Object.fromEntries(SECTIONS.map(([a, , n], k) => ['s' + k, `${n} (${fmt(barT(Math.max(a, tBar(0))))})`])),
  };
  const last = lastChoice();
  const [range, setRange] = useState(last.range in ranges ? last.range : 'song');
  const [quality, setQuality] = useState<RenderPresetName>(last.quality);
  const [name, setName] = useState(project.meta.name);
  const [progress, setProgress] = useState<RenderProgress | null>(null);
  const [result, setResult] = useState<RenderState | null>(null);
  const [perFrame, setPerFrame] = useState<Partial<Record<RenderPresetName, number>>>({});
  const [measuring, setMeasuring] = useState(false);
  const [t0, t1] = rangeSeconds(range, selectedClip);
  const presets = renderPresets(project.format);
  const preset = presets[quality];
  const frames = Math.round((t1 - t0) * preset.fps);
  const isMaster = 'output' in preset && preset.output === 'prores';
  const secondsPerFrame = perFrame[quality];
  const { data: audioSeconds } = useQuery(songLengthQuery(SONG.audio));
  const isSilent = audioSeconds === null;
  const measure = async (q: RenderPresetName) => {
    setMeasuring(true);
    const seconds = await measureRender(presets[q], (t0 + t1) / 2);
    if (seconds != null) setPerFrame(m => ({ ...m, [q]: seconds }));
    setMeasuring(false);
  };
  const pickQuality = (q: RenderPresetName) => {
    setQuality(q);
    rememberChoice(range, q);
    if (perFrame[q] == null && !measuring) void measure(q);
  };
  const pickRange = (r: string) => {
    setRange(r);
    rememberChoice(r, quality);
  };
  const measureOnOpen = useEffectEvent(() => void measure(quality));
  useEffect(() => {
    const timer = setTimeout(() => measureOnOpen(), 150);
    return () => clearTimeout(timer);
  }, []);
  const start = async () => {
    setResult(null);
    setProgress({ done: 0, total: frames });
    const state = await renderRange(t0, t1, { ...preset, name: `${name} ${quality}` }, setProgress);
    setResult(state);
    setProgress(null);
  };
  const busy = !!progress;
  return (
    <Dialog.Root
      open
      onOpenChange={open => {
        if (!open && !busy) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="scrim" />
        <Dialog.Popup className="sheet">
          <Dialog.Title className="sheet-title">Render movie</Dialog.Title>
          <Dialog.Description className="sheet-desc">
            {ratioLabel(project.format)} · {preset.w}×{preset.h}. Rendered here and saved with the song into the
            “renders” folder.
          </Dialog.Description>
          <div className="row">
            <div className="lab static">Range</div>
            <div className="ctl">
              <Popup value={range} options={ranges} onChange={pickRange} />
            </div>
          </div>
          <div className="row">
            <div className="lab static">Quality</div>
            <div className="ctl">
              <Popup
                value={quality}
                options={
                  Object.fromEntries(Object.entries(presets).map(([k, v]) => [k, v.label])) as Record<
                    RenderPresetName,
                    string
                  >
                }
                onChange={pickQuality}
              />
            </div>
          </div>
          <div className="row">
            <div className="lab static">File name</div>
            <div className="ctl">
              <input
                className="num"
                style={{ width: '100%', textAlign: 'left', fontFamily: 'var(--font)' }}
                value={name}
                onChange={e => setName(e.target.value)}
              />
            </div>
          </div>
          <div className="kv">
            <span>Length</span>
            <b>
              {fmt(t1 - t0)} · {frames} frames
            </b>
          </div>
          {isMaster && (
            <div className="kv">
              <span>Disk space</span>
              <b>
                ProRes master ≈ {(masterBytes(frames, preset.w, preset.h) / 1e9).toFixed(1)} GB, plus a smaller MP4 copy
              </b>
            </div>
          )}
          <div className="kv">
            <span>Render time</span>
            <b>
              {secondsPerFrame != null ? (
                `≈ ${fmtDur(secondsPerFrame * frames)} (${secondsPerFrame.toFixed(2)} s a frame on this computer)`
              ) : (
                <button className="tb" disabled={busy || measuring} onClick={() => void measure(quality)}>
                  {measuring ? 'Measuring…' : 'Measure'}
                </button>
              )}
            </b>
          </div>
          {isSilent && (
            <div className="render-silent">
              <span>“{SONG.name}” has no audio file, so this movie cannot be made yet.</span>
              <button
                className="tb"
                onClick={() => {
                  showSongs();
                  onClose();
                }}
              >
                Choose another song
              </button>
            </div>
          )}
          {progress && (
            <>
              <div className="progress">
                <i style={{ width: (100 * progress.done) / Math.max(1, progress.total) + '%' }} />
              </div>
              <div className="kv">
                <span>
                  {progress.encoding
                    ? isMaster
                      ? 'Finishing the master and making the MP4 copy…'
                      : 'Encoding MP4…'
                    : `Frame ${progress.done} of ${progress.total}`}
                </span>
                <b>{progress.left != null ? `~${fmtDur(progress.left)} left` : ''}</b>
              </div>
            </>
          )}
          {result && (
            <div className="kv" style={{ color: result.status === 'done' ? 'var(--green)' : 'var(--red)' }}>
              <span>{result.status === 'done' ? 'Done' : result.status}</span>
              <b style={{ fontSize: 10.5 }}>
                {result.file || ''}
                {result.delivery ? ' · ' + result.delivery : ''}
              </b>
            </div>
          )}
          <div className="actions">
            {busy ? (
              <button
                className="tb"
                onClick={() => {
                  if (runtime.render) runtime.render.stop = true;
                }}
              >
                Stop
              </button>
            ) : (
              <button className="tb" onClick={onClose}>
                Close
              </button>
            )}
            <button className="tb prominent" disabled={busy || isSilent} onClick={() => void start()}>
              Render
            </button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
